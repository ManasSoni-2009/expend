import { useEffect, useRef } from 'react';
import { useSheetStack } from '../components/SheetStackProvider';

declare global {
  interface Window {
    __expendHandleBack?: () => boolean;
    __tabHandleBack?: () => boolean;
  }
}

/**
 * Coordinates hardware Back / Esc dismissal for open sheets, popovers, and overlays.
 * Uses a stable listener ref so stacking/unstacking never churns window listeners,
 * and always pops the true LIFO topmost registered overlay first.
 */
export function useBackHandler(handlers: Array<{ active: boolean; close: () => void }>) {
  const sheetStack = useSheetStack();
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const stackRef = useRef(sheetStack);
  stackRef.current = sheetStack;

  useEffect(() => {
    const dismiss = () => {
      if (stackRef.current?.popTop()) {
        return true;
      }
      const list = handlersRef.current;
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i].active) {
          list[i].close();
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
  }, []);
}
