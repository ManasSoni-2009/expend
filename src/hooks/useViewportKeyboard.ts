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
      document.documentElement.style.setProperty('--vvh', `${Math.round(next.visualHeight)}px`);
      const heightShrank = next.visualHeight < prevHeightRef.current - 40;
      const imeJustOpened = next.imeOpen && !prevImeRef.current;
      prevHeightRef.current = next.visualHeight;
      prevImeRef.current = next.imeOpen;

      setImeOpen((prev) => (prev === next.imeOpen ? prev : next.imeOpen));

      if ((heightShrank || imeJustOpened || next.imeOpen) && isEditableElement(document.activeElement)) {
        keepInputVisible(document.activeElement);
      }
    };

    sync();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', sync);
    vv?.addEventListener('scroll', sync);
    window.addEventListener('resize', sync);
    window.addEventListener('expend-ime-change', sync);

    return () => {
      vv?.removeEventListener('resize', sync);
      vv?.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
      window.removeEventListener('expend-ime-change', sync);
    };
  }, []);

  return { imeOpen };
}

/**
 * Ensures an input (and its surrounding form row) inside an overflow sheet
 * scrolls cleanly into view above an opening Android/iOS soft keyboard and sticky CTAs.
 */
export function keepInputVisible(el: HTMLElement | null): void {
  if (!el || typeof window === 'undefined') return;

  const centerTarget = () => {
    try {
      const targetRow = el.closest('[data-scroll-row]') ?? el;
      const scroller = el.closest('.app-scroll, .smooth-scroll') as HTMLElement | null;
      if (scroller) {
        const scrollerRect = scroller.getBoundingClientRect();
        const targetRect = targetRow.getBoundingClientRect();
        // Position the active input row in the upper ~28% of the scroller so it clears
        // both the soft keyboard below and any sticky Save footer bar.
        const desiredTop = scrollerRect.top + Math.min(scrollerRect.height * 0.28, 108);
        const delta = targetRect.top - desiredTop;
        if (Math.abs(delta) > 8) {
          scroller.scrollTo({
            top: Math.max(0, scroller.scrollTop + delta),
            behavior: 'smooth',
          });
        }
      } else {
        targetRow.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    } catch {
      // Ignore synthetic DOM exceptions
    }
  };

  centerTarget();
  window.setTimeout(centerTarget, 90);
  window.setTimeout(centerTarget, 260);
}
