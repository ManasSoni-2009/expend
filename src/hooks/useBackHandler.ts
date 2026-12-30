import { useEffect } from 'react';
import { useSheetStack } from '../components/SheetStackProvider';

declare global {
  interface Window {
    __expendHandleBack?: () => boolean;
    __tabHandleBack?: () => boolean;
  }
}

/**
 * Coordinates hardware Back / Esc dismissal for open sheets and overlays.
 * Always pops the true LIFO topmost MotionSheet first, then falls back to
 * static handlers (tours, onboarding, popovers).
 */
export function useBackHandler(handlers: Array<{ active: boolean; close: () => void }>) {
  const sheetStack = useSheetStack();

  useEffect(() => {
    const dismiss = () => {
      if (sheetStack?.popTop()) {
        return true;
      }
      for (let i = handlers.length - 1; i >= 0; i--) {
        if (handlers[i].active) {
          handlers[i].close();
          return true;
        }
      }
      return false;
    };
    window.__expendHandleBack = dismiss;
    window.__tabHandleBack = dismiss;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (dismiss()) {
          event.preventDefault();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [handlers, sheetStack]);
}
