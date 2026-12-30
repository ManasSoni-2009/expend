import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

interface StackEntry {
  id: string;
  close: () => void;
}

interface SheetStackActionsValue {
  register: (id: string, close: () => void) => void;
  unregister: (id: string) => void;
  updateClose: (id: string, close: () => void) => void;
  popTop: () => boolean;
}

const SheetStackStateContext = createContext<string[] | null>(null);
const SheetStackActionsContext = createContext<SheetStackActionsValue | null>(null);

export const BASE_SHEET_Z_INDEX = 100;
export const SHEET_Z_STEP = 10;

export function computeSheetStackMetrics(stackIds: string[], id: string): {
  zIndex: number;
  stackIndex: number;
  stackSize: number;
  depthFromTop: number;
  isTop: boolean;
} {
  const stackSize = stackIds.length;
  const idx = stackIds.indexOf(id);
  const stackIndex = idx >= 0 ? idx : stackSize;
  const depthFromTop = idx >= 0 ? Math.max(0, stackSize - 1 - idx) : 0;
  return {
    zIndex: BASE_SHEET_Z_INDEX + stackIndex * SHEET_Z_STEP,
    stackIndex,
    stackSize,
    depthFromTop,
    isTop: idx === -1 || idx === stackSize - 1,
  };
}

export const SheetStackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const entriesRef = useRef<StackEntry[]>([]);
  const [stackIds, setStackIds] = useState<string[]>([]);

  const register = useCallback((id: string, close: () => void) => {
    const existingIdx = entriesRef.current.findIndex((e) => e.id === id);
    if (existingIdx >= 0) {
      entriesRef.current[existingIdx] = { id, close };
      return;
    }
    entriesRef.current = [...entriesRef.current, { id, close }];
    setStackIds(entriesRef.current.map((e) => e.id));
  }, []);

  const updateClose = useCallback((id: string, close: () => void) => {
    const existingIdx = entriesRef.current.findIndex((e) => e.id === id);
    if (existingIdx >= 0) {
      entriesRef.current[existingIdx] = { id, close };
    }
  }, []);

  const unregister = useCallback((id: string) => {
    if (!entriesRef.current.some((e) => e.id === id)) return;
    entriesRef.current = entriesRef.current.filter((e) => e.id !== id);
    setStackIds(entriesRef.current.map((e) => e.id));
  }, []);

  const popTop = useCallback(() => {
    const top = entriesRef.current[entriesRef.current.length - 1];
    if (!top) return false;
    top.close();
    return true;
  }, []);

  const actions = useMemo<SheetStackActionsValue>(
    () => ({ register, unregister, updateClose, popTop }),
    [register, unregister, updateClose, popTop],
  );

  return (
    <SheetStackActionsContext.Provider value={actions}>
      <SheetStackStateContext.Provider value={stackIds}>
        {children}
      </SheetStackStateContext.Provider>
    </SheetStackActionsContext.Provider>
  );
};

export function useSheetStack() {
  return useContext(SheetStackActionsContext);
}

/**
 * Registers an open MotionSheet into the LIFO stack so any 2nd-, 3rd-, or N-degree
 * sheet ALWAYS renders on top of previously opened sheets with depth-aware scaling
 * and exact LIFO Back/Escape dismissal.
 */
export function useSheetStackRegistration(onClose: () => void) {
  const id = useId();
  const actions = useContext(SheetStackActionsContext);
  const stackIds = useContext(SheetStackStateContext);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!actions) return;
    actions.register(id, () => closeRef.current());
    return () => {
      actions.unregister(id);
    };
  }, [actions, id]);

  useEffect(() => {
    if (!actions) return;
    actions.updateClose(id, () => closeRef.current());
  }, [actions, id, onClose]);

  if (!stackIds) {
    return {
      zIndex: BASE_SHEET_Z_INDEX,
      stackIndex: 0,
      stackSize: 1,
      depthFromTop: 0,
      isTop: true,
    };
  }
  return computeSheetStackMetrics(stackIds, id);
}
