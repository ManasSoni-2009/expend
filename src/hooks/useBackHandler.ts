import { useEffect } from 'react';

declare global {
  interface Window {
    __expendHandleBack?: () => boolean;
    __tabHandleBack?: () => boolean;
  }
}

/**
 * Coordinates hardware Back / Esc dismissal for open frosted sheets and popovers.
 * Returns true to native Android MainActivity when an overlay was dismissed.
 */
export function useBackHandler(handlers: Array<{ active: boolean; close: () => void }>) {
  useEffect(() => {
    const handler = () => {
      for (let i = handlers.length - 1; i >= 0; i--) {
        if (handlers[i].active) {
          handlers[i].close();
          return true;
        }
      }
      return false;
    };
    window.__expendHandleBack = handler;
    window.__tabHandleBack = handler;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        for (let i = handlers.length - 1; i >= 0; i--) {
          if (handlers[i].active) {
            event.preventDefault();
            handlers[i].close();
            return;
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [handlers]);
}
