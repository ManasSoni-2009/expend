import { useEffect, useRef, useState } from 'react';

function readKeyboardState(): { visualHeight: number; imeOpen: boolean } {
  if (typeof window === 'undefined') {
    return { visualHeight: 844, imeOpen: false };
  }
  const vvHeight = window.visualViewport?.height ?? window.innerHeight;
  const nativeImeOpen =
    document.documentElement.style.getPropertyValue('--ime-open').trim() === '1';
  const vvShrunk = window.innerHeight - vvHeight > 110;
  return {
    visualHeight: vvHeight,
    imeOpen: nativeImeOpen || vvShrunk,
  };
}

function isEditableElement(node: Element | null): node is HTMLElement {
  if (!node || !(node instanceof HTMLElement)) return false;
  const tag = node.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || node.isContentEditable;
}

/**
 * Syncs `--vvh` (visual viewport height) onto :root and reports live soft-keyboard state
 * across both Android WebView IME insets and mobile browser visualViewport shrinks.
 * Also re-centers focused inputs whenever the keyboard resizes the viewport.
 */
export function useViewportKeyboard() {
  const [imeOpen, setImeOpen] = useState<boolean>(() => readKeyboardState().imeOpen);
  const prevHeightRef = useRef<number>(
    typeof window !== 'undefined' ? window.visualViewport?.height ?? window.innerHeight : 844,
  );
  const prevImeRef = useRef<boolean>(imeOpen);

  useEffect(() => {
    const sync = () => {
      const next = readKeyboardState();
      const roundedHeight = Math.round(next.visualHeight);
      if (Math.abs(roundedHeight - prevHeightRef.current) >= 2) {
        document.documentElement.style.setProperty('--vvh', `${roundedHeight}px`);
      }
      const heightShrankSharply = next.visualHeight < prevHeightRef.current - 80;
      const imeJustOpened = next.imeOpen && !prevImeRef.current;
      prevHeightRef.current = next.visualHeight;
      prevImeRef.current = next.imeOpen;

      setImeOpen((prev) => (prev === next.imeOpen ? prev : next.imeOpen));

      // Only nudge scroll ONCE when IME genuinely opens or collapses viewport —
      // never fight the user mid-keystroke on minor viewport scroll/resize events.
      if ((heightShrankSharply || imeJustOpened) && isEditableElement(document.activeElement)) {
        keepInputVisible(document.activeElement);
      }
    };

    sync();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', sync);
    window.addEventListener('resize', sync);
    window.addEventListener('expend-ime-change', sync);

    return () => {
      vv?.removeEventListener('resize', sync);
      window.removeEventListener('resize', sync);
      window.removeEventListener('expend-ime-change', sync);
    };
  }, []);

  return { imeOpen };
}

let activeScrollTimer: number | null = null;
let activeScrollRaf: number | null = null;

/**
 * Ensures a focused input row scrolls into view cleanly without fighting
 * active typing or firing competing smooth-scroll animations.
 */
export function keepInputVisible(el: HTMLElement | null): void {
  if (!el || typeof window === 'undefined') return;
  if (activeScrollRaf !== null) {
    window.cancelAnimationFrame(activeScrollRaf);
    activeScrollRaf = null;
  }
  if (activeScrollTimer !== null) {
    window.clearTimeout(activeScrollTimer);
    activeScrollTimer = null;
  }

  const nudgeIfClipped = () => {
    try {
      if (!el.isConnected) return;
      const targetRow = el.closest('[data-scroll-row]') ?? el;
      const scroller = el.closest('.app-scroll, .smooth-scroll') as HTMLElement | null;
      if (scroller) {
        const scrollerRect = scroller.getBoundingClientRect();
        const targetRect = targetRow.getBoundingClientRect();
        const visibleTop = scrollerRect.top + 16;
        const visibleBottom = scrollerRect.bottom - 20;
        // Skip scrolling altogether if the input row is already comfortably visible!
        if (targetRect.top >= visibleTop && targetRect.bottom <= visibleBottom) {
          return;
        }
        const desiredTop = scrollerRect.top + Math.min(scrollerRect.height * 0.24, 92);
        const delta = targetRect.top - desiredTop;
        if (Math.abs(delta) > 10) {
          scroller.scrollTo({
            top: Math.max(0, scroller.scrollTop + delta),
            behavior: 'auto',
          });
        }
      } else {
        const r = targetRow.getBoundingClientRect();
        if (r.top < 16 || r.bottom > window.innerHeight - 20) {
          targetRow.scrollIntoView({ block: 'nearest', behavior: 'auto' });
        }
      }
    } catch {
      // Ignore synthetic DOM exceptions
    }
  };

  activeScrollRaf = window.requestAnimationFrame(() => {
    activeScrollRaf = null;
    nudgeIfClipped();
  });
  activeScrollTimer = window.setTimeout(() => {
    activeScrollTimer = null;
    if (document.activeElement === el) nudgeIfClipped();
  }, 180);
}
