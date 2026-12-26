import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  CloudDownload,
  CloudUpload,
  Compass,
  Database,
  Download,
  FileText,
  LogOut,
  MessageSquarePlus,
  Moon,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Star,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { isValidUpiId } from '../engine/upi';
import {
  APP_BRAND,
  CURRENT_RELEASE_NOTES_MD,
  getPrivacyPolicyUrl,
  getReleasesPageUrl,
  getRepoUrl,
  openSafeExternalUrl,
  resolveReleaseRepo,
} from '../config/release';
import type { CurrencySymbol, Settings, TabAppState, ThemeId } from '../types/ledger';
import type { CloudAccount, CloudSyncStatus } from '../engine/firebaseGoogleSync';
import type { ReleaseInfo } from '../engine/updater';
import { buildBlankIssueUrl, type FeedbackAppMeta, type SavedFeedback } from '../engine/feedback';
import { triggerHaptic } from '../design/haptics';
import { keepInputVisible } from '../hooks/useViewportKeyboard';
import {
  SECTION_STAGGER_CONTAINER,
  SECTION_STAGGER_ITEM,
  SPRING_EXPRESSIVE,
  SPRING_SNAPPY,
} from '../design/motion';
import { getGroupedCardRadiusClass, THEME_DEFINITIONS } from '../design/tokens';
import {
  exportExpensesAsCSV,
  exportStateAsJSON,
  parseImportedJSON,
} from '../engine/storage';
import { AccordionSection } from './AccordionSection';
import { ChangelogBlocks } from './ChangelogBlocks';
import { MotionSheet } from './MotionSheet';
import { SegmentedPill } from './SegmentedPill';

interface SettingsSheetProps {
  open: boolean;
  state: TabAppState;
  onClose: () => void;
  onUpdateSettings: (partial: Partial<Settings>) => void;
  onClearAllData: () => void;
  onImportState: (next: TabAppState) => void;
  onOpenTrash?: () => void;
  trashCount?: number;
  onShowInfo: (msg: string) => void;
  appVersion: string;
  appVersionCode: number;
  githubRepo: string;
  isNativeAndroid: boolean;
  sdkInt?: number;
  hasUpdateAvailable?: boolean;
  latestRelease?: ReleaseInfo | null;
  latestReleaseTag?: string | null;
  savedFeedback: SavedFeedback | null;
  onOpenUpdates: () => void;
  onOpenFeedback: () => void;
  onReplayOnboarding: () => void;
  onReplayV2Tour?: () => void;
  cloudAccount: CloudAccount | null;
  cloudDriveConnected?: boolean;
  cloudStatus: CloudSyncStatus;
  cloudLastSyncedAt: string | null;
  cloudConfigured: boolean;
  cloudPendingRestore?: { localCount: number; remoteCount: number; syncedAt: string | null } | null;
  onSignInGoogle: () => void;
  onSyncNow: () => void;
  onRestoreCloud: () => void;
  onSignOutCloud: () => void;
  onConfirmRestorePending: () => void;
  onDismissPendingRestore: () => void;
}

const CURRENCIES: CurrencySymbol[] = ['₹', '$', '€', '£'];

function triggerFileDownload(filename: string, mimeType: string, content: string): void {
  if (window.ExpendNativeBridge?.exportFile) {
    window.ExpendNativeBridge.exportFile(filename, mimeType, content);
    return;
  }
  if (window.TabNativeBridge?.exportFile) {
    window.TabNativeBridge.exportFile(filename, mimeType, content);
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

function pickSwatchCheckColor(hex: string): string {
  const cleaned = hex.replace('#', '');
  if (cleaned.length !== 6) return '#0B0B0D';
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.58 ? '#0B0B0D' : '#FFFFFF';
}

export const SettingsSheet: React.FC<SettingsSheetProps> = memo(({
  open,
  state,
  onClose,
  onUpdateSettings,
  onClearAllData,
  onImportState,
  onOpenTrash,
  trashCount = 0,
  onShowInfo,
  appVersion,
  appVersionCode,
  githubRepo,
  isNativeAndroid,
  sdkInt,
  hasUpdateAvailable = false,
  latestRelease = null,
  latestReleaseTag = null,
  savedFeedback,
  onOpenUpdates,
  onOpenFeedback,
  onReplayOnboarding,
  onReplayV2Tour,
  cloudAccount,
  cloudDriveConnected = true,
  cloudStatus,
  cloudLastSyncedAt,
  cloudConfigured,
  cloudPendingRestore = null,
  onSignInGoogle,
  onSyncNow,
  onRestoreCloud,
  onSignOutCloud,
  onConfirmRestorePending,
  onDismissPendingRestore,
}) => {
  const { settings } = state;
  const [budgetStr, setBudgetStr] = useState(
    settings.monthlyBudget ? String(settings.monthlyBudget) : '',
  );
  const [budgetSavedTick, setBudgetSavedTick] = useState(false);
  const [backupExpanded, setBackupExpanded] = useState(false);
  const [resetExpanded, setResetExpanded] = useState(false);
  const [whatsChangedExpanded, setWhatsChangedExpanded] = useState(false);
  const [privacyExpanded, setPrivacyExpanded] = useState(false);
  const [profileExpanded, setProfileExpanded] = useState(false);
  const [upiDraft, setUpiDraft] = useState(settings.myUpiId ?? '');
  const [nameDraft, setNameDraft] = useState(settings.myDisplayName ?? '');
  const [confirmClear, setConfirmClear] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const budgetTickTimerRef = useRef<number | null>(null);
  const clearDisarmTimerRef = useRef<number | null>(null);

  // Reset transient accordions only when sheet opens (never on budget edits while open)
  useEffect(() => {
    if (open) {
      setBackupExpanded(false);
      setResetExpanded(false);
      setWhatsChangedExpanded(false);
      setPrivacyExpanded(false);
      setProfileExpanded(false);
      setUpiDraft(settings.myUpiId ?? '');
      setNameDraft(settings.myDisplayName ?? '');
      setConfirmClear(false);
      setBudgetSavedTick(false);
    }
  }, [open]);

  // Keep budget input synced externally when sheet opens or setting changes
  useEffect(() => {
    if (open) {
      setBudgetStr(settings.monthlyBudget ? String(settings.monthlyBudget) : '');
    }
  }, [open, settings.monthlyBudget]);

  // Cleanup transient timers on unmount
  useEffect(() => {
    return () => {
      if (budgetTickTimerRef.current) window.clearTimeout(budgetTickTimerRef.current);
      if (clearDisarmTimerRef.current) window.clearTimeout(clearDisarmTimerRef.current);
    };
  }, []);

  // Auto-disarm destructive confirmation after 4s of inactivity
  useEffect(() => {
    if (!confirmClear) return;
    if (clearDisarmTimerRef.current) window.clearTimeout(clearDisarmTimerRef.current);
    clearDisarmTimerRef.current = window.setTimeout(() => {
      setConfirmClear(false);
      clearDisarmTimerRef.current = null;
    }, 4000);
    return () => {
      if (clearDisarmTimerRef.current) {
        window.clearTimeout(clearDisarmTimerRef.current);
        clearDisarmTimerRef.current = null;
      }
    };
  }, [confirmClear]);

  const resolvedRepo = resolveReleaseRepo(githubRepo);
  const appMeta: FeedbackAppMeta = useMemo(
    () => ({
      versionName: appVersion,
      versionCode: appVersionCode,
      isNativeAndroid,
      sdkInt,
    }),
    [appVersion, appVersionCode, isNativeAndroid, sdkInt],
  );

  const isReleaseForCurrentOrNewer =
    Boolean(latestRelease?.body && latestRelease.body.trim().length > 0) &&
    (hasUpdateAvailable || latestRelease?.version === appVersion);
  const changelogMarkdown = isReleaseForCurrentOrNewer && latestRelease
    ? latestRelease.body
    : CURRENT_RELEASE_NOTES_MD;
  const changelogLabel =
    hasUpdateAvailable && latestReleaseTag
      ? `Preview ${latestReleaseTag}`
      : `v${appVersion}`;

  const flashBudgetSaved = () => {
    if (budgetTickTimerRef.current) window.clearTimeout(budgetTickTimerRef.current);
    setBudgetSavedTick(true);
    budgetTickTimerRef.current = window.setTimeout(() => {
      setBudgetSavedTick(false);
      budgetTickTimerRef.current = null;
    }, 1300);
  };

  const handleBudgetCommit = () => {
    const clean = budgetStr.trim();
    if (!clean) {
      if (settings.monthlyBudget !== null) {
        onUpdateSettings({ monthlyBudget: null });
        flashBudgetSaved();
      }
      return;
    }
    const parsed = parseFloat(clean);
    if (Number.isFinite(parsed) && parsed > 0) {
      const rounded = Math.round(parsed);
      if (rounded !== settings.monthlyBudget) {
        onUpdateSettings({ monthlyBudget: rounded });
        flashBudgetSaved();
      }
      setBudgetStr(String(rounded));
    } else {
      // Revert invalid/negative input cleanly
      setBudgetStr(settings.monthlyBudget ? String(settings.monthlyBudget) : '');
    }
  };

  const handleClearBudget = () => {
    triggerHaptic('tick');
    setBudgetStr('');
    if (settings.monthlyBudget !== null) {
      onUpdateSettings({ monthlyBudget: null });
      flashBudgetSaved();
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      triggerHaptic('reject');
      onShowInfo('Backup file too large (max 10 MB)');
      e.target.value = '';
      return;
    }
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

  const handleStarRepo = () => {
    triggerHaptic('confirm');
    openSafeExternalUrl(getRepoUrl(resolvedRepo));
    onShowInfo('Opening expend on GitHub — thanks for starring');
  };

  const handleOpenNewIssue = () => {
    triggerHaptic('click');
    openSafeExternalUrl(buildBlankIssueUrl(resolvedRepo, appMeta));
    onShowInfo('Opening GitHub issue template');
  };

  const currencyOptions = useMemo(
    () => CURRENCIES.map((cur) => ({ id: cur, label: cur })),
    [],
  );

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
                  whileTap={{ scale: 0.9 }}
                  transition={SPRING_SNAPPY}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    triggerHaptic('tick');
                    onClose();
                  }}
                  aria-label="Close settings"
                  className="w-10 h-10 rounded-full flex items-center justify-center matte-pill cursor-pointer absolute right-5 bottom-2.5"
                >
                  <X className="w-4 h-4" strokeWidth={2.2} />
                </motion.button>
              </div>

              <motion.div
                variants={SECTION_STAGGER_CONTAINER}
                initial="hidden"
                animate="visible"
                className="flex-1 overflow-y-auto no-scrollbar app-scroll px-5 space-y-5"
                style={{ paddingBottom: 'max(1.75rem, var(--safe-bottom))' }}
              >
                {/* 1. Appearance Segmented Toggle */}
                <motion.section variants={SECTION_STAGGER_ITEM} className="space-y-2.5">
                  <div className="text-[13px] font-medium text-[var(--md-on-surface-variant)]">
                    Appearance
                  </div>
                  <SegmentedPill
                    layoutId="settingsAppearance"
                    value={settings.mode}
                    onChange={(modeVal) => onUpdateSettings({ mode: modeVal })}
                    options={[
                      { id: 'dark', label: 'Dark', icon: <Moon className="w-3.5 h-3.5" /> },
                      { id: 'light', label: 'Light', icon: <Sun className="w-3.5 h-3.5" /> },
                      { id: 'system', label: 'Auto' },
                    ]}
                  />
                </motion.section>

                {/* 2. Animated Flat Dual-Tone Circular Swatches */}
                <motion.section variants={SECTION_STAGGER_ITEM} className="space-y-3">
                  <div className="text-[13px] font-medium text-[var(--md-on-surface-variant)]">
                    Theme
                  </div>
                  <div
                    role="group"
                    aria-label="Color theme"
                    className="grid grid-cols-3 gap-y-3 gap-x-2"
                  >
                    {THEME_DEFINITIONS.map((theme) => {
                      const active = settings.themeId === theme.id;
                      return (
                        <motion.button
                          key={theme.id}
                          type="button"
                          aria-pressed={active}
                          aria-label={theme.name}
                          whileTap={{ scale: 0.9 }}
                          transition={SPRING_SNAPPY}
                          onClick={() => {
                            triggerHaptic('tick');
                            onUpdateSettings({ themeId: theme.id as ThemeId });
                          }}
                          className="min-h-[48px] flex flex-col items-center gap-1.5 py-1 cursor-pointer rounded-[16px]"
                        >
                          <span className="relative w-[46px] h-[46px] rounded-full flex items-center justify-center">
                            {active && (
                              <motion.span
                                layoutId="themeSwatchRing"
                                transition={SPRING_EXPRESSIVE}
                                aria-hidden="true"
                                className="absolute -inset-[4px] rounded-full pointer-events-none"
                                style={{
                                  border: '2px solid var(--md-primary)',
                                }}
                              />
                            )}
                            <span
                              className="relative w-[46px] h-[46px] rounded-full overflow-hidden flex items-center justify-center"
                              style={{
                                border:
                                  '1px solid color-mix(in srgb, var(--md-on-surface) 14%, transparent)',
                              }}
                            >
                              <DualToneSwatchSvg
                                primary={theme.swatchPrimary}
                                secondary={theme.swatchSecondary}
                              />
                              <AnimatePresence initial={false}>
                                {active && (
                                  <motion.span
                                    key="check"
                                    initial={{ scale: 0.3, opacity: 0, rotate: -18 }}
                                    animate={{ scale: 1, opacity: 1, rotate: 0 }}
                                    exit={{ scale: 0.4, opacity: 0, rotate: 12 }}
                                    transition={SPRING_SNAPPY}
                                    className="relative z-10 w-5 h-5 rounded-full flex items-center justify-center pointer-events-none"
                                    style={{ backgroundColor: theme.swatchPrimary }}
                                  >
                                    <Check
                                      className="w-3.5 h-3.5"
                                      style={{ color: pickSwatchCheckColor(theme.swatchPrimary) }}
                                      strokeWidth={3.2}
                                    />
                                  </motion.span>
                                )}
                              </AnimatePresence>
                            </span>
                          </span>
                          <span
                            className={`text-[12px] transition-colors duration-150 ${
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
                </motion.section>

                {/* 3. Gliding Currency Pill & Monthly Cap */}
                <motion.section variants={SECTION_STAGGER_ITEM} className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <div className="text-[13px] font-medium text-[var(--md-on-surface-variant)]">
                      Currency
                    </div>
                    <SegmentedPill
                      layoutId="settingsCurrency"
                      value={settings.currency}
                      onChange={(cur) => onUpdateSettings({ currency: cur })}
                      options={currencyOptions}
                    />
                  </div>

                  <div className="space-y-2" data-scroll-row="true">
                    <div className="flex items-center justify-between gap-1">
                      <label
                        htmlFor="settings-monthly-cap"
                        className="text-[13px] font-medium text-[var(--md-on-surface-variant)]"
                      >
                        Monthly cap
                      </label>
                      <AnimatePresence>
                        {budgetSavedTick && (
                          <motion.span
                            initial={{ opacity: 0, y: 3, scale: 0.9 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -2, scale: 0.92 }}
                            transition={SPRING_SNAPPY}
                            className="text-[11px] font-semibold inline-flex items-center gap-0.5"
                            style={{ color: 'var(--md-collect-fg)' }}
                          >
                            <Check className="w-3 h-3" strokeWidth={2.6} />
                            <span>Saved</span>
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </div>
                    <div className="focus-ring-field h-[44px] rounded-full px-3.5 flex items-center gap-1.5 matte-well">
                      <span className="text-sm font-semibold opacity-60 text-[var(--md-on-surface)] shrink-0">
                        {settings.currency}
                      </span>
                      <input
                        id="settings-monthly-cap"
                        type="number"
                        min="0"
                        inputMode="numeric"
                        value={budgetStr}
                        onFocus={(e) => keepInputVisible(e.currentTarget)}
                        onChange={(e) => setBudgetStr(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.currentTarget.blur();
                          }
                        }}
                        onBlur={handleBudgetCommit}
                        placeholder="Optional"
                        aria-label="Monthly budget cap"
                        className="w-full min-w-0 h-full bg-transparent font-display font-bold text-sm tabular-nums text-[var(--md-on-surface)] placeholder:font-sans placeholder:font-normal placeholder:text-[var(--md-on-surface-variant)] border-0 outline-none"
                      />
                      <AnimatePresence>
                        {budgetStr.length > 0 && (
                          <motion.button
                            type="button"
                            initial={{ scale: 0.6, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.6, opacity: 0 }}
                            transition={SPRING_SNAPPY}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={handleClearBudget}
                            aria-label="Clear monthly cap"
                            className="w-6 h-6 -mr-1 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] cursor-pointer shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </motion.button>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>
                </motion.section>

                {/* 3.5 Optional Profile & Receive UPI ID (Strictly on-device for QR & links) */}
                <motion.section variants={SECTION_STAGGER_ITEM} className="space-y-2">
                  <div className="matte-well rounded-[24px] overflow-hidden">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.99 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => {
                        triggerHaptic('tick');
                        setProfileExpanded((v) => !v);
                      }}
                      aria-expanded={profileExpanded}
                      className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <Smartphone className="w-4 h-4 text-[var(--md-primary)] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-[14px] font-medium text-[var(--md-on-surface)]">
                            Profile &amp; UPI QR
                          </div>
                          <div className="text-[12px] text-[var(--md-on-surface-variant)] truncate">
                            {settings.myUpiId ? settings.myUpiId : 'Optional · add UPI ID to embed QR on receipts'}
                          </div>
                        </div>
                      </div>
                      <motion.span
                        animate={{ rotate: profileExpanded ? 180 : 0 }}
                        transition={SPRING_SNAPPY}
                        className="text-[var(--md-on-surface-variant)] opacity-75 shrink-0"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </motion.span>
                    </motion.button>

                    <AccordionSection open={profileExpanded} innerClassName="px-4 pb-4 pt-1 space-y-2.5">
                      <div className="focus-ring-field rounded-[14px] card-surface">
                        <input
                          type="text"
                          value={nameDraft}
                          onFocus={(e) => keepInputVisible(e.currentTarget)}
                          onChange={(e) => setNameDraft(e.target.value)}
                          placeholder="Display name (e.g. Manas)"
                          aria-label="Your display name"
                          className="w-full min-h-[42px] px-3.5 bg-transparent text-sm text-[var(--md-on-surface)] border-0 outline-none"
                        />
                      </div>
                      <div className="focus-ring-field rounded-[14px] card-surface">
                        <input
                          type="text"
                          value={upiDraft}
                          onFocus={(e) => keepInputVisible(e.currentTarget)}
                          onChange={(e) => setUpiDraft(e.target.value)}
                          placeholder="Your UPI ID (e.g. name@okaxis)"
                          aria-label="Your UPI ID"
                          className="w-full min-h-[42px] px-3.5 bg-transparent text-sm text-[var(--md-on-surface)] border-0 outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const cleanUpi = upiDraft.trim().toLowerCase();
                          if (cleanUpi && !isValidUpiId(cleanUpi)) {
                            triggerHaptic('reject');
                            onShowInfo('Enter a valid UPI ID (e.g. name@okaxis)');
                            return;
                          }
                          onUpdateSettings({
                            myDisplayName: nameDraft.trim() || undefined,
                            myUpiId: cleanUpi || undefined,
                          });
                          triggerHaptic('confirm');
                          setProfileExpanded(false);
                          onShowInfo(cleanUpi ? 'Profile & UPI QR saved' : 'Profile updated');
                        }}
                        className="primary-solid-btn w-full min-h-[42px] rounded-full text-xs font-bold cursor-pointer"
                      >
                        Save profile
                      </button>
                    </AccordionSection>
                  </div>
                </motion.section>

                {/* 4. Smooth M3E Connected Local Data List */}
                <motion.section variants={SECTION_STAGGER_ITEM} className="space-y-2">
                  <div className="text-[13px] font-medium text-[var(--md-on-surface-variant)]">
                    Data
                  </div>

                  <div className="flex flex-col gap-[3px]">
                    {onOpenTrash && (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.99 }}
                        transition={SPRING_SNAPPY}
                        onClick={() => {
                          triggerHaptic('tick');
                          onClose();
                          onOpenTrash();
                        }}
                        className={`matte-well w-full min-h-[54px] px-4 py-3 ${getGroupedCardRadiusClass(0, 3)} flex items-center justify-between gap-3 text-left cursor-pointer`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <Trash2 className="w-4 h-4 text-[var(--md-on-surface-variant)] shrink-0" />
                          <div className="min-w-0">
                            <div className="text-[14px] font-medium text-[var(--md-on-surface)]">
                              Recently deleted
                            </div>
                            <div className="text-[12px] text-[var(--md-on-surface-variant)]">
                              {trashCount > 0
                                ? `${trashCount} ${trashCount === 1 ? 'item' : 'items'} · restore within 30 days`
                                : 'Trash is empty'}
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[var(--md-on-surface-variant)] opacity-70 shrink-0" />
                      </motion.button>
                    )}
                    {/* Row 1: Backup & Restore */}
                    <div
                      className={`matte-well ${getGroupedCardRadiusClass(onOpenTrash ? 1 : 0, onOpenTrash ? 3 : 2)} overflow-hidden`}
                    >
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.99 }}
                        transition={SPRING_SNAPPY}
                        onClick={() => {
                          triggerHaptic('tick');
                          setBackupExpanded((v) => !v);
                        }}
                        aria-expanded={backupExpanded}
                        className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <Database className="w-4 h-4 text-[var(--md-primary)] shrink-0" />
                          <div className="min-w-0">
                            <div className="text-[14px] font-medium text-[var(--md-on-surface)]">
                              Backup &amp; restore
                            </div>
                            <div className="text-[12px] text-[var(--md-on-surface-variant)]">
                              Export JSON, CSV, or import
                            </div>
                          </div>
                        </div>
                        <motion.span
                          animate={{ rotate: backupExpanded ? 180 : 0 }}
                          transition={SPRING_SNAPPY}
                          className="text-[var(--md-on-surface-variant)] opacity-75 shrink-0"
                        >
                          <ChevronDown className="w-4 h-4" />
                        </motion.span>
                      </motion.button>

                      <AccordionSection
                        open={backupExpanded}
                        innerClassName="px-4 pb-3.5 pt-1 flex flex-wrap items-center gap-2"
                      >
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.95 }}
                          transition={SPRING_SNAPPY}
                          tabIndex={backupExpanded ? 0 : -1}
                          onClick={() => {
                            triggerHaptic('click');
                            triggerFileDownload(
                              `expend-backup-${new Date().toISOString().slice(0, 10)}.json`,
                              'application/json',
                              exportStateAsJSON(state),
                            );
                            onShowInfo('JSON backup exported');
                          }}
                          className="min-h-[40px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 card-surface text-[var(--md-on-surface)] cursor-pointer"
                        >
                          <span>Export JSON</span>
                          <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                        </motion.button>

                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.95 }}
                          transition={SPRING_SNAPPY}
                          tabIndex={backupExpanded ? 0 : -1}
                          onClick={() => {
                            triggerHaptic('click');
                            triggerFileDownload(
                              `expend-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
                              'text/csv',
                              exportExpensesAsCSV(state),
                            );
                            onShowInfo('CSV ledger exported');
                          }}
                          className="min-h-[40px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 card-surface text-[var(--md-on-surface)] cursor-pointer"
                        >
                          <span>CSV</span>
                          <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                        </motion.button>

                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.95 }}
                          transition={SPRING_SNAPPY}
                          tabIndex={backupExpanded ? 0 : -1}
                          onClick={() => {
                            triggerHaptic('tick');
                            fileInputRef.current?.click();
                          }}
                          className="min-h-[40px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 card-surface text-[var(--md-primary)] cursor-pointer"
                        >
                          <span>Import</span>
                          <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                        </motion.button>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".json,application/json"
                          onChange={handleImportFile}
                          className="sr-only"
                        />
                      </AccordionSection>
                    </div>

                    {/* Row 2: Clear Local Data */}
                    <div
                      className={`matte-well ${getGroupedCardRadiusClass(onOpenTrash ? 2 : 1, onOpenTrash ? 3 : 2)} overflow-hidden`}
                    >
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.99 }}
                        transition={SPRING_SNAPPY}
                        onClick={() => {
                          triggerHaptic('tick');
                          setResetExpanded((v) => !v);
                          setConfirmClear(false);
                        }}
                        aria-expanded={resetExpanded}
                        className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <RotateCcw className="w-4 h-4 text-[var(--md-on-surface-variant)] shrink-0" />
                          <div className="min-w-0">
                            <div className="text-[14px] font-medium text-[var(--md-on-surface)]">
                              Reset data
                            </div>
                            <div className="text-[12px] text-[var(--md-on-surface-variant)]">
                              Erase local entries &amp; start fresh
                            </div>
                          </div>
                        </div>
                        <motion.span
                          animate={{ rotate: resetExpanded ? 180 : 0 }}
                          transition={SPRING_SNAPPY}
                          className="text-[var(--md-on-surface-variant)] opacity-75 shrink-0"
                        >
                          <ChevronDown className="w-4 h-4" />
                        </motion.span>
                      </motion.button>

                      <AccordionSection
                        open={resetExpanded}
                        innerClassName="px-4 pb-3.5 pt-1 flex flex-wrap items-center gap-2"
                      >
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.95 }}
                          transition={SPRING_SNAPPY}
                          tabIndex={resetExpanded ? 0 : -1}
                          onClick={() => {
                            if (!confirmClear) {
                              triggerHaptic('tick');
                              setConfirmClear(true);
                              return;
                            }
                            triggerHaptic('confirm');
                            onClearAllData();
                            setConfirmClear(false);
                            onClose();
                          }}
                          className="min-h-[40px] px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-200"
                          style={{
                            backgroundColor: confirmClear
                              ? 'var(--md-owe-bg)'
                              : 'var(--md-surface-container)',
                            color: 'var(--md-owe-fg)',
                          }}
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <AnimatePresence mode="popLayout" initial={false}>
                            <motion.span
                              key={confirmClear ? 'confirm' : 'idle'}
                              initial={{ opacity: 0, y: 4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -4 }}
                              transition={SPRING_SNAPPY}
                            >
                              {confirmClear ? 'Tap again to erase all' : 'Clear all data'}
                            </motion.span>
                          </AnimatePresence>
                        </motion.button>
                      </AccordionSection>
                    </div>
                  </div>
                </motion.section>

                {/* 5. Optional Cloud Backup (Firebase Auth + Google Drive appDataFolder) */}
                <motion.section variants={SECTION_STAGGER_ITEM} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-medium text-[var(--md-on-surface-variant)]">
                      Cloud backup
                    </span>
                    <span className="text-[11.5px] font-medium text-[var(--md-on-surface-variant)]">
                      Optional · Drive appData
                    </span>
                  </div>

                  <div className="matte-well rounded-[24px] p-4 overflow-hidden">
                    <AnimatePresence mode="popLayout" initial={false}>
                      {!cloudAccount ? (
                        <motion.div
                          key="cloud-signed-out"
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={SPRING_SNAPPY}
                          className="flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-full bg-[var(--md-surface-container)] flex items-center justify-center text-[var(--md-primary)] shrink-0">
                              <Cloud className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-[14px] font-semibold text-[var(--md-on-surface)]">
                                Firebase &amp; Google Drive
                              </div>
                              <div className="text-[12px] text-[var(--md-on-surface-variant)]">
                                {cloudConfigured
                                  ? 'Private sync across your devices'
                                  : 'Add Firebase project keys to enable'}
                              </div>
                            </div>
                          </div>

                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.94 }}
                            transition={SPRING_SNAPPY}
                            disabled={cloudStatus === 'signing_in'}
                            onClick={onSignInGoogle}
                            className="primary-solid-btn min-h-[40px] px-4 rounded-full text-xs font-bold shrink-0 cursor-pointer disabled:opacity-60"
                          >
                            {cloudStatus === 'signing_in' ? 'Signing in…' : 'Sign in'}
                          </motion.button>
                        </motion.div>
                      ) : (
                        <motion.div
                          key="cloud-signed-in"
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={SPRING_SNAPPY}
                          className="space-y-3"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              {cloudAccount.photoUrl ? (
                                <img
                                  src={cloudAccount.photoUrl}
                                  alt={cloudAccount.displayName}
                                  className="w-10 h-10 rounded-full shrink-0 object-cover"
                                />
                              ) : (
                                <div
                                  className="w-10 h-10 rounded-full flex items-center justify-center font-display font-bold text-sm shrink-0"
                                  style={{
                                    backgroundColor: 'var(--md-primary-container)',
                                    color: 'var(--md-on-primary-container)',
                                  }}
                                >
                                  {(cloudAccount.displayName || cloudAccount.email || 'G')
                                    .charAt(0)
                                    .toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="text-[14px] font-semibold text-[var(--md-on-surface)] truncate">
                                  {cloudAccount.displayName}
                                </div>
                                <div className="text-[12px] text-[var(--md-on-surface-variant)] truncate">
                                  Live groups active ·{' '}
                                  {cloudStatus === 'drive_reauth_required' || !cloudDriveConnected
                                    ? 'Drive needs reconnect'
                                    : cloudLastSyncedAt
                                      ? `Drive synced ${new Date(cloudLastSyncedAt).toLocaleTimeString('en-US', {
                                          hour: 'numeric',
                                          minute: '2-digit',
                                        })}`
                                      : 'Drive ready'}
                                </div>
                              </div>
                            </div>

                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.9 }}
                              transition={SPRING_SNAPPY}
                              onClick={onSignOutCloud}
                              aria-label="Sign out of Google backup"
                              className="w-10 h-10 rounded-full card-surface flex items-center justify-center text-[var(--md-on-surface-variant)] hover:text-[var(--md-owe-fg)] cursor-pointer shrink-0"
                            >
                              <LogOut className="w-4 h-4" />
                            </motion.button>
                          </div>

                          <AnimatePresence>
                            {cloudPendingRestore && (
                              <motion.div
                                initial={{ opacity: 0, y: 4, scale: 0.97 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, y: -4, scale: 0.97 }}
                                transition={SPRING_SNAPPY}
                                className="card-surface rounded-[18px] p-3 flex flex-wrap items-center justify-between gap-2"
                              >
                                <div className="text-[12px] text-[var(--md-on-surface)]">
                                  <div className="font-semibold">Existing Drive backup found</div>
                                  <div className="text-[11px] text-[var(--md-on-surface-variant)] tabular-nums">
                                    Local: {cloudPendingRestore.localCount} · Cloud: {cloudPendingRestore.remoteCount}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.94 }}
                                    transition={SPRING_SNAPPY}
                                    onClick={onConfirmRestorePending}
                                    className="min-h-[38px] px-3.5 rounded-full text-[12px] font-bold cursor-pointer"
                                    style={{
                                      backgroundColor: 'var(--md-primary-container)',
                                      color: 'var(--md-on-primary-container)',
                                    }}
                                  >
                                    Restore
                                  </motion.button>
                                  <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.94 }}
                                    transition={SPRING_SNAPPY}
                                    onClick={onDismissPendingRestore}
                                    className="min-h-[38px] px-3.5 rounded-full text-[12px] font-semibold matte-pill cursor-pointer"
                                  >
                                    Keep local
                                  </motion.button>
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>

                          {cloudStatus === 'drive_reauth_required' || !cloudDriveConnected ? (
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.96 }}
                              transition={SPRING_SNAPPY}
                              onClick={onSignInGoogle}
                              className="primary-solid-btn w-full min-h-[42px] px-4 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Cloud className="w-3.5 h-3.5" />
                              <span>Reconnect Google Drive backup</span>
                            </motion.button>
                          ) : (
                            <div className="flex items-center gap-2">
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.96 }}
                                transition={SPRING_SNAPPY}
                                disabled={cloudStatus === 'syncing' || cloudStatus === 'restoring'}
                                onClick={onSyncNow}
                                className="flex-1 min-h-[42px] px-3 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 card-surface text-[var(--md-on-surface)] cursor-pointer disabled:opacity-55"
                              >
                                {cloudStatus === 'syncing' ? (
                                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--md-primary)]" />
                                ) : (
                                  <CloudUpload className="w-3.5 h-3.5 text-[var(--md-primary)]" />
                                )}
                                <span>{cloudStatus === 'syncing' ? 'Syncing…' : 'Sync now'}</span>
                              </motion.button>
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.96 }}
                                transition={SPRING_SNAPPY}
                                disabled={cloudStatus === 'syncing' || cloudStatus === 'restoring'}
                                onClick={onRestoreCloud}
                                className="flex-1 min-h-[42px] px-3 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 card-surface text-[var(--md-on-surface)] cursor-pointer disabled:opacity-55"
                              >
                                {cloudStatus === 'restoring' ? (
                                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <CloudDownload className="w-3.5 h-3.5" />
                                )}
                                <span>{cloudStatus === 'restoring' ? 'Restoring…' : 'Restore'}</span>
                              </motion.button>
                            </div>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </motion.section>

                {/* 6. About expend — Updates, Formatted Changelog, Star, Issues, Rating & Privacy */}
                <motion.section variants={SECTION_STAGGER_ITEM} className="space-y-2.5">
                  <div className="text-[13px] font-medium text-[var(--md-on-surface-variant)]">
                    About
                  </div>

                  <div className="flex flex-col gap-[3px]">
                    {/* Row 0: Version & Updates */}
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.99 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => {
                        triggerHaptic('click');
                        onClose();
                        onOpenUpdates();
                      }}
                      className={`matte-well w-full min-h-[60px] px-4 py-3 ${getGroupedCardRadiusClass(0, 5)} flex items-center justify-between gap-3 text-left cursor-pointer`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <img
                          src="./icons/expend-icon.svg"
                          alt="expend app icon"
                          className="w-9 h-9 rounded-[11px] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-[14.5px] font-semibold text-[var(--md-on-surface)] flex items-center gap-2">
                            <span>{APP_BRAND.name}</span>
                            <span className="text-[12px] font-medium text-[var(--md-on-surface-variant)] tabular-nums">
                              v{appVersion} · Build {appVersionCode}
                            </span>
                          </div>
                          <div className="text-[12px] text-[var(--md-on-surface-variant)] truncate">
                            {hasUpdateAvailable && latestReleaseTag
                              ? `Update ${latestReleaseTag} ready on GitHub`
                              : 'Updates, alerts & release channel'}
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
                        <ChevronRight className="w-4 h-4 text-[var(--md-on-surface-variant)] opacity-70 shrink-0" />
                      )}
                    </motion.button>

                    {/* Row 1: What's changed (Structured Expandable Changelog) */}
                    <div
                      className={`matte-well ${getGroupedCardRadiusClass(1, 5)} overflow-hidden`}
                    >
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.99 }}
                        transition={SPRING_SNAPPY}
                        onClick={() => {
                          triggerHaptic('tick');
                          setWhatsChangedExpanded((v) => !v);
                        }}
                        aria-expanded={whatsChangedExpanded}
                        className="w-full min-h-[54px] px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <FileText className="w-4 h-4 text-[var(--md-primary)] shrink-0" />
                          <div className="min-w-0">
                            <div className="text-[14px] font-medium text-[var(--md-on-surface)]">
                              What’s changed
                            </div>
                            <div className="text-[12px] text-[var(--md-on-surface-variant)] tabular-nums">
                              {changelogLabel} highlights &amp; notes
                            </div>
                          </div>
                        </div>
                        <motion.span
                          animate={{ rotate: whatsChangedExpanded ? 180 : 0 }}
                          transition={SPRING_SNAPPY}
                          className="text-[var(--md-on-surface-variant)] opacity-75 shrink-0"
                        >
                          <ChevronDown className="w-4 h-4" />
                        </motion.span>
                      </motion.button>

                      <AccordionSection
                        open={whatsChangedExpanded}
                        innerClassName="px-4 pb-4 pt-1 space-y-3"
                      >
                        <div className="card-surface rounded-[18px] p-3.5">
                          <ChangelogBlocks
                            markdown={changelogMarkdown}
                            maxInitialBlocks={8}
                            compact
                          />
                        </div>
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          transition={SPRING_SNAPPY}
                          tabIndex={whatsChangedExpanded ? 0 : -1}
                          onClick={() => {
                            triggerHaptic('click');
                            openSafeExternalUrl(getReleasesPageUrl(resolvedRepo));
                          }}
                          className="min-h-[38px] px-3 rounded-full inline-flex items-center gap-1.5 text-[12px] font-semibold card-surface text-[var(--md-primary)] cursor-pointer"
                        >
                          <span>All releases on GitHub</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </motion.button>
                      </AccordionSection>
                    </div>

                    {/* Row 2: Optional Rate & Feedback */}
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.99 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => {
                        triggerHaptic('tick');
                        onClose();
                        onOpenFeedback();
                      }}
                      className={`matte-well w-full min-h-[54px] px-4 py-3 ${getGroupedCardRadiusClass(2, 5)} flex items-center justify-between gap-3 text-left cursor-pointer`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <Star
                          className="w-4 h-4 shrink-0"
                          style={{
                            color: savedFeedback
                              ? 'var(--md-primary)'
                              : 'var(--md-on-surface-variant)',
                          }}
                          fill={savedFeedback ? 'currentColor' : 'none'}
                        />
                        <div className="min-w-0">
                          <div className="text-[14px] font-medium text-[var(--md-on-surface)]">
                            Rate &amp; feedback
                          </div>
                          <div className="text-[12px] text-[var(--md-on-surface-variant)]">
                            {savedFeedback
                              ? `Rated ${savedFeedback.rating}/5 · Tap to edit or send`
                              : 'Optional · Share thoughts privately'}
                          </div>
                        </div>
                      </div>
                      {savedFeedback ? (
                        <span
                          className="px-2.5 py-1 rounded-full text-[11.5px] font-bold tabular-nums inline-flex items-center gap-1 shrink-0"
                          style={{
                            backgroundColor: 'var(--md-primary-container)',
                            color: 'var(--md-on-primary-container)',
                          }}
                        >
                          <Star className="w-3 h-3" fill="currentColor" />
                          <span>{savedFeedback.rating}/5</span>
                        </span>
                      ) : (
                        <ChevronRight className="w-4 h-4 text-[var(--md-on-surface-variant)] opacity-70 shrink-0" />
                      )}
                    </motion.button>

                    {/* Row 3: Privacy & Data Safety Disclosure */}
                    <div
                      className={`matte-well ${getGroupedCardRadiusClass(3, 5)} overflow-hidden`}
                    >
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.99 }}
                        transition={SPRING_SNAPPY}
                        onClick={() => {
                          triggerHaptic('tick');
                          setPrivacyExpanded((v) => !v);
                        }}
                        aria-expanded={privacyExpanded}
                        className="w-full min-h-[54px] px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <ShieldCheck
                            className="w-4 h-4 shrink-0"
                            style={{ color: 'var(--md-collect-fg)' }}
                          />
                          <div className="min-w-0">
                            <div className="text-[14px] font-medium text-[var(--md-on-surface)]">
                              Privacy &amp; data safety
                            </div>
                            <div className="text-[12px] text-[var(--md-on-surface-variant)]">
                              Local-first · Zero ads or analytics
                            </div>
                          </div>
                        </div>
                        <motion.span
                          animate={{ rotate: privacyExpanded ? 180 : 0 }}
                          transition={SPRING_SNAPPY}
                          className="text-[var(--md-on-surface-variant)] opacity-75 shrink-0"
                        >
                          <ChevronDown className="w-4 h-4" />
                        </motion.span>
                      </motion.button>

                      <AccordionSection
                        open={privacyExpanded}
                        innerClassName="px-4 pb-4 pt-1 space-y-2.5"
                      >
                        <div className="card-surface rounded-[18px] p-3.5 space-y-2 text-[12.5px] leading-relaxed text-[var(--md-on-surface-variant)]">
                          <p className="m-0">
                            All expenses, friends, and ratings stay strictly on your device. No trackers, ads, or contact-list access.
                          </p>
                          <p className="m-0">
                            Optional Google Drive sync writes only to expend’s hidden <code className="font-mono text-[0.9em] text-[var(--md-on-surface)]">appDataFolder</code>. OAuth tokens are excluded from Android Auto Backup.
                          </p>
                        </div>
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          transition={SPRING_SNAPPY}
                          tabIndex={privacyExpanded ? 0 : -1}
                          onClick={() => {
                            triggerHaptic('click');
                            openSafeExternalUrl(getPrivacyPolicyUrl(resolvedRepo));
                          }}
                          className="min-h-[38px] px-3 rounded-full inline-flex items-center gap-1.5 text-[12px] font-semibold card-surface text-[var(--md-primary)] cursor-pointer"
                        >
                          <span>Full privacy policy</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </motion.button>
                      </AccordionSection>
                    </div>

                    {/* Row 4: Replay Walkthrough / v2 Update Tour */}
                    <div className="grid grid-cols-1 gap-[3px]">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.99 }}
                        transition={SPRING_SNAPPY}
                        onClick={() => {
                          triggerHaptic('tick');
                          onReplayOnboarding();
                        }}
                        className={`matte-well w-full min-h-[52px] px-4 py-3 ${onReplayV2Tour ? 'rounded-t-[6px] rounded-b-[6px]' : getGroupedCardRadiusClass(4, 5)} flex items-center justify-between gap-3 text-left cursor-pointer`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Compass className="w-4 h-4 text-[var(--md-on-surface-variant)] shrink-0" />
                          <span className="text-[14px] font-medium text-[var(--md-on-surface)]">
                            Replay walkthrough
                          </span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[var(--md-on-surface-variant)] opacity-70 shrink-0" />
                      </motion.button>
                      {onReplayV2Tour && (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.99 }}
                          transition={SPRING_SNAPPY}
                          onClick={() => {
                            triggerHaptic('tick');
                            onReplayV2Tour();
                          }}
                          className="matte-well w-full min-h-[52px] px-4 py-3 rounded-t-[6px] rounded-b-[24px] flex items-center justify-between gap-3 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <ShieldCheck className="w-4 h-4 text-[var(--md-primary)] shrink-0" />
                            <span className="text-[14px] font-medium text-[var(--md-on-surface)]">
                              What’s new in v2.0 tour
                            </span>
                          </div>
                          <ChevronRight className="w-4 h-4 text-[var(--md-on-surface-variant)] opacity-70 shrink-0" />
                        </motion.button>
                      )}
                    </div>
                  </div>

                  {/* Quick GitHub Community Actions: Star repo & Issues / Suggestions */}
                  <div className="grid grid-cols-2 gap-2 pt-0.5">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      transition={SPRING_SNAPPY}
                      onClick={handleStarRepo}
                      className="matte-well min-h-[46px] px-3.5 rounded-[18px] text-[13px] font-semibold text-[var(--md-on-surface)] inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Star
                        className="w-4 h-4 text-[var(--md-primary)] shrink-0"
                        strokeWidth={2}
                      />
                      <span className="truncate">Star repo</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      transition={SPRING_SNAPPY}
                      onClick={handleOpenNewIssue}
                      className="matte-well min-h-[46px] px-3.5 rounded-[18px] text-[13px] font-semibold text-[var(--md-on-surface)] inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <MessageSquarePlus
                        className="w-4 h-4 text-[var(--md-on-surface-variant)] shrink-0"
                        strokeWidth={2}
                      />
                      <span className="truncate">Issues &amp; ideas</span>
                    </motion.button>
                  </div>

                  <div className="text-center text-[11.5px] text-[var(--md-on-surface-variant)] pt-1 tabular-nums">
                    {APP_BRAND.packageName} · Open source on GitHub
                  </div>
                </motion.section>
              </motion.div>
            </>
          )}
        </MotionSheet>
      )}
    </AnimatePresence>
  );
});

SettingsSheet.displayName = 'SettingsSheet';
