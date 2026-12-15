import React, { memo, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  Moon,
  RotateCcw,
  Sun,
  Trash2,
} from 'lucide-react';
import { APP_BRAND } from '../config/release';
import type { CurrencySymbol, Settings, TabAppState, ThemeId } from '../types/ledger';
import { triggerHaptic } from '../design/haptics';
import { MotionSheet } from './MotionSheet';
import { SegmentedPill } from './SegmentedPill';
import { SPRING_SNAPPY } from '../design/motion';
import { getGroupedCardRadiusClass, THEME_DEFINITIONS } from '../design/tokens';
import {
  exportExpensesAsCSV,
  exportStateAsJSON,
  parseImportedJSON,
} from '../engine/storage';

interface SettingsSheetProps {
  open: boolean;
  state: TabAppState;
  onClose: () => void;
  onUpdateSettings: (partial: Partial<Settings>) => void;
  onLoadSampleData: () => void;
  onClearAllData: () => void;
  onImportState: (next: TabAppState) => void;
  onShowInfo: (msg: string) => void;
  appVersion: string;
  hasUpdateAvailable?: boolean;
  latestReleaseTag?: string | null;
  onOpenUpdates: () => void;
}

const CURRENCIES: CurrencySymbol[] = ['₹', '$', '€', '£'];

function triggerFileDownload(filename: string, mimeType: string, content: string): void {
  const nativeExport =
    window.ExpendNativeBridge?.exportFile ?? window.TabNativeBridge?.exportFile;
  if (nativeExport) {
    nativeExport(filename, mimeType, content);
    return;
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Dual-tone flat circular swatch via SVG (zero CSS glossy gradients).
 */
const DualToneSwatchSvg: React.FC<{ primary: string; secondary: string }> = ({
  primary,
  secondary,
}) => (
  <svg
    viewBox="0 0 48 48"
    className="absolute inset-0 w-full h-full rounded-full pointer-events-none"
    aria-hidden="true"
  >
    <circle cx="24" cy="24" r="24" fill={secondary} />
    <path d="M 40.97 7.03 A 24 24 0 0 0 7.03 40.97 Z" fill={primary} />
  </svg>
);

export const SettingsSheet: React.FC<SettingsSheetProps> = memo(({
  open,
  state,
  onClose,
  onUpdateSettings,
  onLoadSampleData,
  onClearAllData,
  onImportState,
  onShowInfo,
  appVersion,
  hasUpdateAvailable = false,
  latestReleaseTag = null,
  onOpenUpdates,
}) => {
  const { settings } = state;
  const [budgetStr, setBudgetStr] = useState(
    settings.monthlyBudget ? String(settings.monthlyBudget) : '',
  );
  const [backupExpanded, setBackupExpanded] = useState(false);
  const [resetExpanded, setResetExpanded] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setBudgetStr(settings.monthlyBudget ? String(settings.monthlyBudget) : '');
      setBackupExpanded(false);
      setResetExpanded(false);
      setConfirmClear(false);
    }
  }, [open, settings.monthlyBudget]);

  const handleBudgetBlurOrSave = () => {
    const clean = budgetStr.trim();
    if (!clean) {
      onUpdateSettings({ monthlyBudget: null });
      return;
    }
    const parsed = parseFloat(clean);
    if (Number.isFinite(parsed) && parsed > 0) {
      onUpdateSettings({ monthlyBudget: Math.round(parsed) });
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const imported = parseImportedJSON(text);
      if (imported) {
        onImportState(imported);
        onClose();
      } else {
        onShowInfo('Invalid expend JSON backup file');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <AnimatePresence>
      {open && (
        <MotionSheet
          onClose={onClose}
          ariaLabelledBy="settings-title"
          maxHeightClass="max-h-[90dvh]"
        >
          {(dragControls) => (
            <>
              {/* Solid Drag-to-dismiss Header */}
              <div
                onPointerDown={(e) => dragControls.start(e)}
                className="relative px-5 pt-3 pb-4 shrink-0 flex items-center justify-center touch-none select-none cursor-grab active:cursor-grabbing"
              >
                <div className="flex flex-col items-center gap-3">
                  <div className="w-10 h-1 rounded-full matte-handle" aria-hidden="true" />
                  <h2
                    id="settings-title"
                    className="font-display font-bold text-[17px] tracking-[-0.02em] text-[var(--md-on-surface)] m-0"
                  >
                    Preferences
                  </h2>
                </div>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  transition={SPRING_SNAPPY}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    triggerHaptic('tick');
                    onClose();
                  }}
                  aria-label="Close settings"
                  className="w-9 h-9 rounded-full flex items-center justify-center matte-pill cursor-pointer absolute right-5 bottom-3"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </motion.button>
              </div>

              <div
                className="flex-1 overflow-y-auto no-scrollbar app-scroll px-5 space-y-5"
                style={{ paddingBottom: 'max(1.5rem, var(--safe-bottom))' }}
              >
                {/* 1. Appearance Segmented Toggle */}
                <section className="space-y-2.5">
                  <div className="text-[13px] font-medium text-[var(--md-on-surface-variant)]">
                    Appearance
                  </div>
                  <SegmentedPill
                    layoutId="settingsAppearance"
                    value={settings.mode}
                    onChange={(modeVal) => onUpdateSettings({ mode: modeVal })}
                    options={[
                      { id: 'dark', label: 'Dark', icon: <Moon className="w-4 h-4" /> },
                      { id: 'light', label: 'Light', icon: <Sun className="w-4 h-4" /> },
                    ]}
                  />
                </section>

                {/* 2. Flat Dual-Tone Circular Swatches (Zero glossy CSS gradients) */}
                <section className="space-y-3">
                  <div className="text-[13px] font-medium text-[var(--md-on-surface-variant)]">
                    Theme
                  </div>
                  <div className="grid grid-cols-3 gap-y-3 gap-x-2">
                    {THEME_DEFINITIONS.map((theme) => {
                      const active = settings.themeId === theme.id;
                      return (
                        <motion.button
                          key={theme.id}
                          type="button"
                          whileTap={{ scale: 0.92 }}
                          transition={SPRING_SNAPPY}
                          onClick={() => onUpdateSettings({ themeId: theme.id as ThemeId })}
                          className="flex flex-col items-center gap-1.5 py-0.5 cursor-pointer"
                        >
                          <span
                            className="relative w-[46px] h-[46px] rounded-full flex items-center justify-center"
                            style={{
                              boxShadow: active
                                ? '0 0 0 2px var(--md-surface), 0 0 0 4px var(--md-primary)'
                                : undefined,
                            }}
                          >
                            <DualToneSwatchSvg
                              primary={theme.swatchPrimary}
                              secondary={theme.swatchSecondary}
                            />
                            {active && (
                              <span
                                className="relative z-10 w-5 h-5 rounded-full flex items-center justify-center pointer-events-none"
                                style={{ backgroundColor: theme.swatchPrimary }}
                              >
                                <Check
                                  className="w-3.5 h-3.5"
                                  style={{ color: '#0B0B0D' }}
                                  strokeWidth={3.2}
                                />
                              </span>
                            )}
                          </span>
                          <span
                            className={`text-[12px] ${
                              active
                                ? 'font-semibold text-[var(--md-on-surface)]'
                                : 'font-medium text-[var(--md-on-surface-variant)]'
                            }`}
                          >
                            {theme.shortName}
                          </span>
                        </motion.button>
                      );
                    })}
                  </div>
                </section>

                {/* 3. Currency & Monthly Cap */}
                <section className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <div className="text-[13px] font-medium text-[var(--md-on-surface-variant)]">
                      Currency
                    </div>
                    <div className="grid grid-cols-4 gap-1 p-1 rounded-[18px] segmented-track">
                      {CURRENCIES.map((cur) => {
                        const active = settings.currency === cur;
                        return (
                          <button
                            key={cur}
                            type="button"
                            onClick={() => {
                              triggerHaptic('tick');
                              onUpdateSettings({ currency: cur });
                            }}
                            className={`min-h-[40px] rounded-[13px] font-display font-bold text-sm cursor-pointer transition-colors ${
                              active ? 'segmented-indicator' : ''
                            }`}
                            style={{
                              color: active
                                ? 'var(--md-primary)'
                                : 'var(--md-on-surface-variant)',
                            }}
                          >
                            {cur}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-[13px] font-medium text-[var(--md-on-surface-variant)]">
                      Monthly cap
                    </div>
                    <div className="focus-ring-field rounded-[18px] px-3.5 py-1 flex items-center gap-1.5 matte-well">
                      <span className="text-sm font-semibold opacity-55 text-[var(--md-on-surface)]">
                        {settings.currency}
                      </span>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={budgetStr}
                        onChange={(e) => setBudgetStr(e.target.value)}
                        onBlur={handleBudgetBlurOrSave}
                        placeholder="Optional"
                        aria-label="Monthly budget cap"
                        className="w-full min-w-0 min-h-[40px] bg-transparent font-display font-bold text-sm tabular-nums text-[var(--md-on-surface)] border-0 outline-none"
                      />
                    </div>
                  </div>
                </section>

                {/* 4. Compact 2-Row M3E Connected Local Data List */}
                <section className="space-y-2">
                  <div className="text-[13px] font-medium text-[var(--md-on-surface-variant)]">
                    Data
                  </div>

                  <div className="flex flex-col gap-[3px]">
                    {/* Row 1: Backup & Restore */}
                    <div
                      className={`matte-well ${getGroupedCardRadiusClass(0, 2)} overflow-hidden`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tick');
                          setBackupExpanded((v) => !v);
                        }}
                        aria-expanded={backupExpanded}
                        className="w-full min-h-[54px] px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <Database className="w-4 h-4 text-[var(--md-primary)] shrink-0" />
                          <div className="min-w-0">
                            <div className="text-[14px] font-medium text-[var(--md-on-surface)]">
                              Backup & restore
                            </div>
                            <div className="text-[11.5px] text-[var(--md-on-surface-variant)]">
                              Export JSON, CSV, or import
                            </div>
                          </div>
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 text-[var(--md-on-surface-variant)] opacity-60 shrink-0 transition-transform duration-200 ${
                            backupExpanded ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      <AnimatePresence>
                        {backupExpanded && (
                          <motion.div
                            initial={{ opacity: 0, y: -4, scaleY: 0.94 }}
                            animate={{ opacity: 1, y: 0, scaleY: 1 }}
                            exit={{ opacity: 0, y: -4, scaleY: 0.96 }}
                            transition={SPRING_SNAPPY}
                            style={{ transformOrigin: 'top center' }}
                            className="px-4 pb-3.5 pt-1 flex flex-wrap items-center gap-2"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic('click');
                                triggerFileDownload(
                                  `expend-backup-${new Date().toISOString().slice(0, 10)}.json`,
                                  'application/json',
                                  exportStateAsJSON(state),
                                );
                                onShowInfo('JSON backup exported');
                              }}
                              className="min-h-[36px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 card-surface text-[var(--md-on-surface)] cursor-pointer"
                            >
                              <span>Export JSON</span>
                              <ChevronRight className="w-3.5 h-3.5 opacity-55" />
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic('click');
                                triggerFileDownload(
                                  `expend-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
                                  'text/csv',
                                  exportExpensesAsCSV(state),
                                );
                                onShowInfo('CSV ledger exported');
                              }}
                              className="min-h-[36px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 card-surface text-[var(--md-on-surface)] cursor-pointer"
                            >
                              <span>CSV</span>
                              <ChevronRight className="w-3.5 h-3.5 opacity-55" />
                            </button>

                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="min-h-[36px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 card-surface text-[var(--md-primary)] cursor-pointer"
                            >
                              <span>Import</span>
                              <ChevronRight className="w-3.5 h-3.5 opacity-55" />
                            </button>
                            <input
                              ref={fileInputRef}
                              type="file"
                              accept=".json,application/json"
                              onChange={handleImportFile}
                              className="sr-only"
                            />
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    {/* Row 2: Reset Data */}
                    <div
                      className={`matte-well ${getGroupedCardRadiusClass(1, 2)} overflow-hidden`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tick');
                          setResetExpanded((v) => !v);
                          setConfirmClear(false);
                        }}
                        aria-expanded={resetExpanded}
                        className="w-full min-h-[54px] px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <RotateCcw className="w-4 h-4 text-[var(--md-on-surface-variant)] shrink-0" />
                          <div className="min-w-0">
                            <div className="text-[14px] font-medium text-[var(--md-on-surface)]">
                              Reset data
                            </div>
                            <div className="text-[11.5px] text-[var(--md-on-surface-variant)]">
                              Demo data or clear ledger
                            </div>
                          </div>
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 text-[var(--md-on-surface-variant)] opacity-60 shrink-0 transition-transform duration-200 ${
                            resetExpanded ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      <AnimatePresence>
                        {resetExpanded && (
                          <motion.div
                            initial={{ opacity: 0, y: -4, scaleY: 0.94 }}
                            animate={{ opacity: 1, y: 0, scaleY: 1 }}
                            exit={{ opacity: 0, y: -4, scaleY: 0.96 }}
                            transition={SPRING_SNAPPY}
                            style={{ transformOrigin: 'top center' }}
                            className="px-4 pb-3.5 pt-1 flex flex-wrap items-center gap-2"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onLoadSampleData();
                                onClose();
                              }}
                              className="min-h-[36px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 card-surface text-[var(--md-on-surface)] cursor-pointer"
                            >
                              <span>Load demo data</span>
                              <ChevronRight className="w-3.5 h-3.5 opacity-55" />
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                if (!confirmClear) {
                                  triggerHaptic('tick');
                                  setConfirmClear(true);
                                  return;
                                }
                                onClearAllData();
                                setConfirmClear(false);
                                onClose();
                              }}
                              className="min-h-[36px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                              style={{
                                backgroundColor: confirmClear
                                  ? 'var(--md-owe-bg)'
                                  : 'var(--md-surface-container)',
                                color: 'var(--md-owe-fg)',
                              }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{confirmClear ? 'Confirm clear all' : 'Clear all'}</span>
                              <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>
                </section>

                {/* 5. About expend & GitHub Release Updates */}
                <section className="space-y-2">
                  <div className="text-[13px] font-medium text-[var(--md-on-surface-variant)]">
                    App
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('click');
                      onClose();
                      onOpenUpdates();
                    }}
                    className="matte-well w-full min-h-[58px] px-4 py-3 rounded-[24px] flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <img
                        src="./icons/expend-icon.svg"
                        alt="expend"
                        className="w-8 h-8 rounded-[10px] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-[14px] font-semibold text-[var(--md-on-surface)] flex items-center gap-1.5">
                          <span>{APP_BRAND.name}</span>
                          <span className="text-[12px] font-normal text-[var(--md-on-surface-variant)] tabular-nums">
                            v{appVersion}
                          </span>
                        </div>
                        <div className="text-[11.5px] text-[var(--md-on-surface-variant)] truncate">
                          {hasUpdateAvailable && latestReleaseTag
                            ? `Update ${latestReleaseTag} ready on GitHub`
                            : 'Updates, notifications & release notes'}
                        </div>
                      </div>
                    </div>

                    {hasUpdateAvailable ? (
                      <span
                        className="px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
                        style={{
                          backgroundColor: 'var(--md-primary-container)',
                          color: 'var(--md-on-primary-container)',
                        }}
                      >
                        <Download className="w-3 h-3" />
                        <span>Update</span>
                      </span>
                    ) : (
                      <ChevronRight className="w-4 h-4 text-[var(--md-on-surface-variant)] opacity-60 shrink-0" />
                    )}
                  </button>
                </section>
              </div>
            </>
          )}
        </MotionSheet>
      )}
    </AnimatePresence>
  );
});

SettingsSheet.displayName = 'SettingsSheet';
