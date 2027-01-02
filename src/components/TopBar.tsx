import React, { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, ChevronDown, ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { formatMonthLabel, getMonthKey, getTodayISO, shiftMonthKey } from '../engine/ledger';
import { SCRIM_TRANSITION, SPRING_SHEET, SPRING_SNAPPY } from '../design/motion';
import type { Expense, ThemeId } from '../types/ledger';
import { triggerHaptic } from '../design/haptics';
import { useSheetStack } from './SheetStackProvider';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

interface TopBarProps {
  selectedMonth: string;
  onSelectMonth: (monthKey: string) => void;
  onOpenSettings: () => void;
  themeId: ThemeId;
  expenses: Expense[];
  hasUpdateAvailable?: boolean;
  hasLiveGroups?: boolean;
  hasUnreadActivity?: boolean;
  onOpenActivity?: () => void;
}

export const TopBar: React.FC<TopBarProps> = memo(({
  selectedMonth,
  onSelectMonth,
  onOpenSettings,
  themeId,
  expenses,
  hasUpdateAvailable = false,
  hasLiveGroups = false,
  hasUnreadActivity = false,
  onOpenActivity,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [browseYear, setBrowseYear] = useState<number>(() => Number(selectedMonth.slice(0, 4)) || new Date().getFullYear());
  const [anchorPos, setAnchorPos] = useState<{ top: number; left: number }>({ top: 64, left: 20 });
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const pickerStackId = useId();
  const sheetStack = useSheetStack();
  const todayMonthKey = getMonthKey(getTodayISO());

  useEffect(() => {
    const handleScroll = () => {
      const next = window.scrollY > 12;
      setScrolled((prev) => (prev === next ? prev : next));
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Keep browseYear synced to selectedMonth whenever picker opens or month steps externally
  useEffect(() => {
    const y = Number(selectedMonth.slice(0, 4));
    if (Number.isInteger(y) && y > 1900 && y < 3000) {
      setBrowseYear(y);
    }
  }, [selectedMonth, pickerOpen]);

  const updateAnchor = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const popoverWidth = 276;
    const clampedLeft = Math.max(16, Math.min(rect.left, window.innerWidth - popoverWidth - 16));
    const clampedTop = Math.min(rect.bottom + 8, window.innerHeight - 310);
    setAnchorPos({ top: Math.max(16, clampedTop), left: clampedLeft });
  }, []);

  useLayoutEffect(() => {
    if (!pickerOpen) return;
    updateAnchor();
    window.addEventListener('resize', updateAnchor);
    window.addEventListener('scroll', updateAnchor, { passive: true });
    return () => {
      window.removeEventListener('resize', updateAnchor);
      window.removeEventListener('scroll', updateAnchor);
    };
  }, [pickerOpen, updateAnchor]);

  // Register popover in LIFO Back/Escape stack WITHOUT shrinking the background shell
  useEffect(() => {
    if (!pickerOpen || !sheetStack) return;
    sheetStack.register(pickerStackId, () => setPickerOpen(false), { scaleShell: false });
    return () => {
      sheetStack.unregister(pickerStackId);
    };
  }, [pickerOpen, pickerStackId, sheetStack]);

  const monthsWithExpenses = useMemo(() => {
    const set = new Set<string>();
    for (const exp of expenses) {
      if (!exp.deletedAt) set.add(getMonthKey(exp.dateISO));
    }
    return set;
  }, [expenses]);

  const pickerPortal =
    typeof document !== 'undefined' && document.body
      ? createPortal(
          <AnimatePresence>
            {pickerOpen && (
              <>
                <motion.div
                  key="month-picker-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={SCRIM_TRANSITION}
                  className="fixed inset-0 z-[54]"
                  style={{
                    backgroundColor:
                      themeId === 'nothing-lucent' ? 'rgba(0, 0, 0, 0.36)' : 'rgba(0, 0, 0, 0.16)',
                  }}
                  onClick={() => setPickerOpen(false)}
                  aria-hidden="true"
                />
                <motion.div
                  key="month-picker-popover"
                  role="dialog"
                  aria-label="Choose month and year"
                  initial={{ opacity: 0, y: -8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.96 }}
                  transition={SPRING_SHEET}
                  style={{
                    top: anchorPos.top,
                    left: anchorPos.left,
                    transformOrigin: 'top left',
                  }}
                  className="opaque-popover month-picker-popover fixed z-[55] w-[276px] rounded-[24px] p-3"
                >
                  {/* Year Stepper */}
                  <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-[color-mix(in_srgb,var(--md-on-surface)_10%,transparent)]">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.9 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => {
                        triggerHaptic('tick');
                        setBrowseYear((y) => Math.max(2000, y - 1));
                      }}
                      aria-label="Previous year"
                      className="w-9 h-9 rounded-full flex items-center justify-center matte-pill cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </motion.button>
                    <span
                      className="text-[15px] font-display font-bold tabular-nums tracking-[-0.01em] text-[var(--md-on-surface)]"
                      aria-live="polite"
                    >
                      {browseYear}
                    </span>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.9 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => {
                        triggerHaptic('tick');
                        setBrowseYear((y) => Math.min(2100, y + 1));
                      }}
                      aria-label="Next year"
                      className="w-9 h-9 rounded-full flex items-center justify-center matte-pill cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </motion.button>
                  </div>

                  {/* 3x4 Month Grid */}
                  <div className="grid grid-cols-3 gap-1.5" role="grid" aria-label={`Months in ${browseYear}`}>
                    {SHORT_MONTHS.map((label, idx) => {
                      const monthKey = `${browseYear}-${String(idx + 1).padStart(2, '0')}`;
                      const isSelected = monthKey === selectedMonth;
                      const isTodayMonth = monthKey === todayMonthKey;
                      const hasEntries = monthsWithExpenses.has(monthKey);
                      return (
                        <motion.button
                          key={monthKey}
                          type="button"
                          whileTap={{ scale: 0.94 }}
                          transition={SPRING_SNAPPY}
                          aria-pressed={isSelected}
                          aria-label={formatMonthLabel(monthKey, 'long')}
                          onClick={() => {
                            triggerHaptic('tick');
                            onSelectMonth(monthKey);
                            setPickerOpen(false);
                          }}
                          className="relative h-10 rounded-[12px] flex flex-col items-center justify-center text-[13px] cursor-pointer transition-colors"
                          style={{
                            backgroundColor: isSelected
                              ? 'var(--md-primary)'
                              : isTodayMonth
                                ? 'var(--md-surface-container-high)'
                                : 'transparent',
                            color: isSelected ? 'var(--md-on-primary)' : 'var(--md-on-surface)',
                            fontWeight: isSelected || isTodayMonth ? 700 : 500,
                          }}
                        >
                          <span className="leading-none">{label}</span>
                          {hasEntries && (
                            <span
                              aria-hidden="true"
                              className="w-1 h-1 rounded-full mt-1"
                              style={{
                                backgroundColor: isSelected
                                  ? 'var(--md-on-primary)'
                                  : themeId === 'nothing-lucent'
                                    ? '#D71921'
                                    : 'var(--md-primary)',
                                opacity: isSelected ? 0.85 : 0.9,
                              }}
                            />
                          )}
                        </motion.button>
                      );
                    })}
                  </div>

                  {/* Quick Linear Steppers + Today */}
                  <div className="flex items-center justify-between gap-1.5 pt-2.5 mt-2.5 border-t border-[color-mix(in_srgb,var(--md-on-surface)_10%,transparent)]">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('tick');
                        const next = shiftMonthKey(selectedMonth, -1);
                        onSelectMonth(next);
                        setBrowseYear(Number(next.slice(0, 4)));
                      }}
                      aria-label="Previous month"
                      className="h-8 px-2.5 rounded-full text-[11.5px] font-semibold matte-well text-[var(--md-on-surface-variant)] cursor-pointer inline-flex items-center gap-0.5"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Prev</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('tick');
                        onSelectMonth(todayMonthKey);
                        setBrowseYear(Number(todayMonthKey.slice(0, 4)));
                        setPickerOpen(false);
                      }}
                      className="h-8 px-3 rounded-full text-[11.5px] font-semibold matte-well text-[var(--md-primary)] cursor-pointer"
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('tick');
                        const next = shiftMonthKey(selectedMonth, 1);
                        onSelectMonth(next);
                        setBrowseYear(Number(next.slice(0, 4)));
                      }}
                      aria-label="Next month"
                      className="h-8 px-2.5 rounded-full text-[11.5px] font-semibold matte-well text-[var(--md-on-surface-variant)] cursor-pointer inline-flex items-center gap-0.5"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>,
          document.body,
        )
      : null;

  return (
    <header
      data-theme={themeId}
      className={`sticky top-0 ${pickerOpen ? 'z-[35]' : 'z-20'} px-5 pb-2 transition-colors duration-200`}
      style={{
        paddingTop: 'max(0.75rem, var(--safe-top))',
        backgroundColor: scrolled
          ? themeId === 'ios-liquid'
            ? 'color-mix(in srgb, var(--md-surface) 56%, transparent)'
            : themeId === 'nothing-lucent'
              ? 'color-mix(in srgb, var(--md-surface) 58%, transparent)'
              : 'var(--md-surface)'
          : 'transparent',
        WebkitBackdropFilter:
          scrolled && themeId === 'ios-liquid'
            ? 'blur(22px) saturate(200%)'
            : scrolled && themeId === 'nothing-lucent'
              ? 'blur(20px) saturate(135%)'
              : undefined,
        backdropFilter:
          scrolled && themeId === 'ios-liquid'
            ? 'blur(22px) saturate(200%)'
            : scrolled && themeId === 'nothing-lucent'
              ? 'blur(20px) saturate(135%)'
              : undefined,
        borderBottom: scrolled
          ? themeId === 'nothing-lucent'
            ? '1px solid color-mix(in srgb, var(--md-on-surface) 10%, transparent)'
            : themeId === 'ios-liquid'
              ? '0.5px solid color-mix(in srgb, var(--md-on-surface) 10%, transparent)'
              : undefined
          : undefined,
      }}
    >
      <div className="h-12 flex items-center justify-between gap-2">
        {/* Clean Borderless Editorial Month Trigger */}
        <div className="relative min-w-0">
          <motion.button
            ref={triggerRef}
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={SPRING_SNAPPY}
            onClick={() => {
              triggerHaptic('tick');
              setPickerOpen((o) => !o);
            }}
            aria-expanded={pickerOpen}
            aria-haspopup="dialog"
            aria-label="Choose month"
            className="min-h-[44px] -ml-1.5 px-1.5 rounded-full inline-flex items-center gap-1.5 font-display font-bold text-[20px] tracking-[-0.025em] text-[var(--md-on-surface)] hover:opacity-85 transition-opacity cursor-pointer"
          >
            <span className="truncate">{formatMonthLabel(selectedMonth, 'long')}</span>
            <ChevronDown
              className={`w-[18px] h-[18px] text-[var(--md-on-surface-variant)] transition-transform duration-200 shrink-0 ${
                pickerOpen ? 'rotate-180' : ''
              }`}
              strokeWidth={2.2}
            />
          </motion.button>
          {pickerPortal}
        </div>

        {/* Right Controls: Conditional Live Activity Bell + Matte Preferences Circle */}
        <div className="flex items-center gap-2 shrink-0">
          {hasLiveGroups && onOpenActivity && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              transition={SPRING_SNAPPY}
              onClick={() => {
                triggerHaptic('tick');
                onOpenActivity();
              }}
              aria-label="Live group activity"
              className="relative w-10 h-10 rounded-full flex items-center justify-center card-surface text-[var(--md-on-surface)] cursor-pointer shrink-0"
            >
              <Bell className="w-[18px] h-[18px]" strokeWidth={2} />
              {hasUnreadActivity && (
                <span
                  aria-hidden="true"
                  className="absolute top-2 right-2 w-2 h-2 rounded-full ring-[1.5px] ring-[var(--md-surface)]"
                  style={{ backgroundColor: 'var(--md-owe-fg)' }}
                />
              )}
            </motion.button>
          )}
          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            transition={SPRING_SNAPPY}
            onClick={() => {
              triggerHaptic('click');
              onOpenSettings();
            }}
            aria-label="Theme and settings"
            className="relative w-10 h-10 rounded-full flex items-center justify-center card-surface text-[var(--md-on-surface)] cursor-pointer shrink-0"
          >
            <SlidersHorizontal className="w-[18px] h-[18px]" strokeWidth={2} />
            <span
              aria-hidden="true"
              className="absolute bottom-1.5 right-1.5 w-2 h-2 rounded-full ring-[1.5px] ring-[var(--md-surface)]"
              style={{
                backgroundColor: hasUpdateAvailable
                  ? 'var(--md-owe-fg)'
                  : 'var(--md-primary)',
              }}
            />
          </motion.button>
        </div>
      </div>
    </header>
  );
});

TopBar.displayName = 'TopBar';
