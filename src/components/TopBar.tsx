import React, { memo, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, ChevronDown, ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { formatMonthLabel, getMonthKey, getTodayISO, shiftMonthKey } from '../engine/ledger';
import { SPRING_SHEET, SPRING_SNAPPY } from '../design/motion';
import type { Expense, ThemeId } from '../types/ledger';
import { triggerHaptic } from '../design/haptics';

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

  useEffect(() => {
    const handleScroll = () => {
      const next = window.scrollY > 12;
      setScrolled((prev) => (prev === next ? prev : next));
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const monthOptions = useMemo(() => {
    const currentMonth = getMonthKey(getTodayISO());
    const set = new Set<string>();
    for (let offset = 0; offset >= -12; offset -= 1) {
      set.add(shiftMonthKey(currentMonth, offset));
    }
    set.add(selectedMonth);
    for (const exp of expenses) {
      if (!exp.deletedAt) set.add(getMonthKey(exp.dateISO));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [expenses, selectedMonth]);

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
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={SPRING_SNAPPY}
            onClick={() => {
              triggerHaptic('tick');
              setPickerOpen((o) => !o);
            }}
            aria-expanded={pickerOpen}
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

          <AnimatePresence>
            {pickerOpen && (
              <>
                <div
                  className="fixed inset-0 z-[34]"
                  onClick={() => setPickerOpen(false)}
                  aria-hidden="true"
                />
                <motion.div
                  initial={{ opacity: 0, y: -8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.96 }}
                  transition={SPRING_SHEET}
                  className="opaque-popover absolute left-0 top-[50px] z-30 w-64 rounded-[26px] p-2.5"
                >
                  {/* Step Controls (+ Year Jump) Inside Solid Opaque Popover */}
                  <div className="space-y-1.5 pb-2 mb-1.5 border-b border-[color-mix(in_srgb,var(--md-on-surface)_8%,transparent)]">
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tick');
                          onSelectMonth(shiftMonthKey(selectedMonth, -1));
                        }}
                        aria-label="Previous month"
                        className="w-9 h-9 rounded-full flex items-center justify-center matte-pill cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <span className="text-[13px] font-display font-semibold text-[var(--md-on-surface)]">
                        {formatMonthLabel(selectedMonth, 'short')}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tick');
                          onSelectMonth(shiftMonthKey(selectedMonth, 1));
                        }}
                        aria-label="Next month"
                        className="w-9 h-9 rounded-full flex items-center justify-center matte-pill cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tick');
                          onSelectMonth(shiftMonthKey(selectedMonth, -12));
                        }}
                        className="h-7 px-2.5 rounded-full text-[11px] font-semibold matte-well text-[var(--md-on-surface-variant)] cursor-pointer tabular-nums"
                      >
                        −1 yr
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tick');
                          onSelectMonth(getMonthKey(getTodayISO()));
                          setPickerOpen(false);
                        }}
                        className="h-7 px-2.5 rounded-full text-[11px] font-semibold matte-well text-[var(--md-primary)] cursor-pointer"
                      >
                        Today
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tick');
                          onSelectMonth(shiftMonthKey(selectedMonth, 12));
                        }}
                        className="h-7 px-2.5 rounded-full text-[11px] font-semibold matte-well text-[var(--md-on-surface-variant)] cursor-pointer tabular-nums"
                      >
                        +1 yr
                      </button>
                    </div>
                  </div>

                  <div className="max-h-56 overflow-y-auto no-scrollbar app-scroll space-y-1">
                    {monthOptions.map((mKey) => {
                      const active = mKey === selectedMonth;
                      return (
                        <button
                          key={mKey}
                          type="button"
                          onClick={() => {
                            triggerHaptic('tick');
                            onSelectMonth(mKey);
                            setPickerOpen(false);
                          }}
                          className="w-full min-h-[42px] px-3 rounded-[14px] flex items-center justify-between text-left text-[13.5px] font-medium transition-colors cursor-pointer"
                          style={{
                            backgroundColor: active ? 'var(--md-primary-container)' : 'transparent',
                            color: active
                              ? 'var(--md-on-primary-container)'
                              : 'var(--md-on-surface)',
                            fontWeight: active ? 600 : 500,
                          }}
                        >
                          <span>{formatMonthLabel(mKey, 'long')}</span>
                          {mKey === getMonthKey(getTodayISO()) && (
                            <span className="text-[11px] opacity-70">Now</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>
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
