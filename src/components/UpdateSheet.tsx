import React, { memo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUpRight,
  Bell,
  Check,
  CheckCircle2,
  Download,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { APP_BRAND, openSafeExternalUrl } from '../config/release';
import { SPRING_EXPRESSIVE, SPRING_SNAPPY } from '../design/motion';
import { triggerHaptic } from '../design/haptics';
import {
  formatReleaseBytes,
  isReleaseNewerThan,
  type ReleaseInfo,
  type UpdatePhase,
} from '../engine/updater';
import { ChangelogBlocks } from './ChangelogBlocks';
import { MotionSheet } from './MotionSheet';

interface UpdateSheetProps {
  open: boolean;
  onClose: () => void;
  appDetails: {
    versionName: string;
    versionCode: number;
    packageName: string;
    githubRepo: string;
    isNativeAndroid: boolean;
    canInstallPackages: boolean;
    notificationsAllowed: boolean;
  };
  phase: UpdatePhase;
  progress: number;
  error: string | null;
  release: ReleaseInfo | null;
  lastCheckedAt: string | null;
  justVerifiedUpToDate?: boolean;
  autoCheckEnabled: boolean;
  notificationsEnabled: boolean;
  onToggleAutoCheck: (next: boolean) => void;
  onToggleNotifications: (next: boolean) => void;
  onCheckNow: () => void;
  onInstallUpdate: () => void;
  onOpenReleasesPage: () => void;
  onRequestNotifyPermission: () => void;
}

function formatCheckedTime(iso: string | null): string {
  if (!iso) return 'Not checked yet';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Recently checked';
  return `Checked ${dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })}, ${dt.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  })}`;
}

export const UpdateSheet: React.FC<UpdateSheetProps> = memo(({
  open,
  onClose,
  appDetails,
  phase,
  progress,
  error,
  release,
  lastCheckedAt,
  justVerifiedUpToDate = false,
  autoCheckEnabled,
  notificationsEnabled,
  onToggleAutoCheck,
  onToggleNotifications,
  onCheckNow,
  onInstallUpdate,
  onOpenReleasesPage,
  onRequestNotifyPermission,
}) => {
  const isBusy = phase === 'checking' || phase === 'downloading' || phase === 'installing';
  const hasUpdate = isReleaseNewerThan(release, appDetails.versionName);
  const hasChangelog = Boolean(release?.body && release.body.trim().length > 0);
  const sizeStr = release ? formatReleaseBytes(release.apkSizeBytes) : '';

  return (
    <AnimatePresence>
      {open && (
        <MotionSheet
          onClose={onClose}
          ariaLabelledBy="update-sheet-title"
          maxHeightClass="max-h-[90dvh]"
        >
          {(dragControls) => (
            <>
              {/* Symmetrical Drag Header */}
              <div
                onPointerDown={(e) => dragControls.start(e)}
                className="px-5 pt-3 pb-3 shrink-0 touch-none select-none cursor-grab active:cursor-grabbing"
              >
                <div className="w-10 h-1 rounded-full matte-handle mx-auto mb-3.5" aria-hidden="true" />
                <div className="flex items-center justify-between gap-2 min-h-[36px]">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    transition={SPRING_SNAPPY}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      triggerHaptic('tick');
                      onOpenReleasesPage();
                    }}
                    disabled={!appDetails.githubRepo}
                    aria-label="Open GitHub releases"
                    className="w-10 h-10 rounded-full flex items-center justify-center matte-pill cursor-pointer shrink-0 disabled:opacity-45"
                  >
                    <ArrowUpRight className="w-4 h-4" />
                  </motion.button>

                  <h2
                    id="update-sheet-title"
                    className="font-display font-bold text-[17px] tracking-[-0.02em] text-[var(--md-on-surface)] m-0"
                  >
                    App updates
                  </h2>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    transition={SPRING_SNAPPY}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      triggerHaptic('tick');
                      onClose();
                    }}
                    aria-label="Close updates"
                    className="w-10 h-10 rounded-full flex items-center justify-center matte-pill cursor-pointer shrink-0"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                      <path d="M18 6 6 18M6 6l12 12" />
                    </svg>
                  </motion.button>
                </div>
              </div>

              <div
                className="flex-1 overflow-y-auto no-scrollbar app-scroll px-5 space-y-5"
                style={{ paddingBottom: 'max(1.5rem, var(--safe-bottom))' }}
              >
                {/* 1. App Identity & Current Version Card */}
                <div className="matte-well rounded-[24px] p-4 space-y-4">
                  <div className="flex items-center gap-3.5">
                    <div
                      className="w-12 h-12 rounded-[15px] flex items-center justify-center shrink-0 overflow-hidden"
                      style={{ backgroundColor: '#0B0F0C' }}
                    >
                      <img
                        src="./icons/expend-icon.svg"
                        alt="expend app icon"
                        className="w-12 h-12"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-extrabold text-[19px] tracking-[-0.03em] text-[var(--md-on-surface)]">
                          {APP_BRAND.name}
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums"
                          style={{
                            backgroundColor: hasUpdate
                              ? 'var(--md-primary-container)'
                              : 'var(--md-surface-container)',
                            color: hasUpdate
                              ? 'var(--md-on-primary-container)'
                              : 'var(--md-on-surface-variant)',
                          }}
                        >
                          v{appDetails.versionName}
                        </span>
                      </div>
                      <div className="text-[12px] text-[var(--md-on-surface-variant)] truncate mt-0.5">
                        {appDetails.packageName} · Build {appDetails.versionCode}
                      </div>
                    </div>
                  </div>

                  {/* Dynamic Status Box */}
                  <div className="card-surface rounded-[18px] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {hasUpdate ? (
                          <Download className="w-4 h-4 text-[var(--md-primary)] shrink-0" />
                        ) : phase === 'error' || phase === 'permission_required' ? (
                          <ShieldAlert className="w-4 h-4 shrink-0" style={{ color: 'var(--md-owe-fg)' }} />
                        ) : (
                          <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--md-collect-fg)' }} />
                        )}
                        <span className="font-display font-semibold text-[14px] text-[var(--md-on-surface)] truncate">
                          {phase === 'checking'
                            ? 'Checking GitHub releases...'
                            : phase === 'downloading'
                              ? `Downloading ${release?.tagName ?? 'update'} · ${progress}%`
                              : phase === 'installing' || phase === 'ready_to_install'
                                ? 'Preparing Android installer...'
                                : phase === 'installed'
                                  ? 'Update installed'
                                  : phase === 'permission_required'
                                    ? 'Allow unknown app installs'
                                    : hasUpdate && release
                                      ? `${release.tagName} available`
                                      : phase === 'error'
                                        ? error || 'Check failed'
                                        : 'Up to date'}
                        </span>
                      </div>
                      {sizeStr && hasUpdate && (
                        <span className="text-[11.5px] font-medium tabular-nums text-[var(--md-on-surface-variant)] shrink-0">
                          {sizeStr}
                        </span>
                      )}
                    </div>

                    {phase === 'downloading' && (
                      <div className="h-[5px] rounded-full overflow-hidden segmented-track">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.max(4, progress)}%` }}
                          transition={SPRING_EXPRESSIVE}
                          className="h-full rounded-full"
                          style={{ backgroundColor: 'var(--md-primary)' }}
                        />
                      </div>
                    )}

                    <div className="text-[11.5px] text-[var(--md-on-surface-variant)]">
                      {appDetails.githubRepo
                        ? `${appDetails.githubRepo} · ${formatCheckedTime(lastCheckedAt)}`
                        : 'Configure GitHub repo to enable release feed'}
                    </div>
                  </div>
                </div>

                {/* 2. Structured Changelog Notes (if a release is loaded) */}
                {hasChangelog && release && (
                  <div className="space-y-2">
                    <div className="text-[13px] font-medium text-[var(--md-on-surface-variant)]">
                      {hasUpdate ? `What’s new in ${release.tagName}` : `Release notes (${release.tagName})`}
                    </div>
                    <div className="matte-well rounded-[20px] p-4 space-y-3">
                      <ChangelogBlocks markdown={release.body} maxInitialBlocks={12} />
                      {release.htmlUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('click');
                            openSafeExternalUrl(release.htmlUrl);
                          }}
                          className="min-h-[36px] px-2 -ml-2 rounded-full inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--md-primary)] cursor-pointer hover:opacity-85 transition-opacity"
                        >
                          <span>View release on GitHub</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* 3. Update & Notification Toggles */}
                <div className="space-y-2">
                  <div className="text-[13px] font-medium text-[var(--md-on-surface-variant)]">
                    Update preferences
                  </div>

                  <div className="flex flex-col gap-[3px]">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={autoCheckEnabled}
                      onClick={() => {
                        triggerHaptic('tick');
                        onToggleAutoCheck(!autoCheckEnabled);
                      }}
                      className="matte-well rounded-t-[20px] rounded-b-[6px] min-h-[60px] px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <RefreshCw className="w-4 h-4 text-[var(--md-on-surface-variant)] shrink-0" />
                        <div>
                          <div className="text-[14px] font-medium text-[var(--md-on-surface)]">
                            Auto-check releases
                          </div>
                          <div className="text-[12px] text-[var(--md-on-surface-variant)]">
                            Check GitHub releases periodically on launch
                          </div>
                        </div>
                      </div>
                      <span
                        aria-hidden="true"
                        className="w-11 h-6 rounded-full p-0.5 transition-colors duration-200 flex items-center shrink-0"
                        style={{
                          backgroundColor: autoCheckEnabled
                            ? 'var(--md-primary)'
                            : 'var(--md-surface-container)',
                        }}
                      >
                        <motion.span
                          animate={{ x: autoCheckEnabled ? 20 : 0 }}
                          transition={SPRING_SNAPPY}
                          className="w-5 h-5 rounded-full"
                          style={{
                            backgroundColor: autoCheckEnabled
                              ? 'var(--md-on-primary)'
                              : 'var(--md-on-surface-variant)',
                          }}
                        />
                      </span>
                    </button>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={notificationsEnabled}
                      onClick={() => {
                        triggerHaptic('tick');
                        onToggleNotifications(!notificationsEnabled);
                        if (!notificationsEnabled && !appDetails.notificationsAllowed) {
                          onRequestNotifyPermission();
                        }
                      }}
                      className="matte-well rounded-t-[6px] rounded-b-[20px] min-h-[60px] px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Bell className="w-4 h-4 text-[var(--md-on-surface-variant)] shrink-0" />
                        <div>
                          <div className="text-[14px] font-medium text-[var(--md-on-surface)]">
                            Release notifications
                          </div>
                          <div className="text-[12px] text-[var(--md-on-surface-variant)]">
                            Alert in-app &amp; Android tray when updates drop
                          </div>
                        </div>
                      </div>
                      <span
                        aria-hidden="true"
                        className="w-11 h-6 rounded-full p-0.5 transition-colors duration-200 flex items-center shrink-0"
                        style={{
                          backgroundColor: notificationsEnabled
                            ? 'var(--md-primary)'
                            : 'var(--md-surface-container)',
                        }}
                      >
                        <motion.span
                          animate={{ x: notificationsEnabled ? 20 : 0 }}
                          transition={SPRING_SNAPPY}
                          className="w-5 h-5 rounded-full"
                          style={{
                            backgroundColor: notificationsEnabled
                              ? 'var(--md-on-primary)'
                              : 'var(--md-on-surface-variant)',
                          }}
                        />
                      </span>
                    </button>
                  </div>
                </div>

                {/* 4. Primary Action Buttons */}
                <div className="space-y-2.5 pt-1">
                  {hasUpdate ? (
                    <>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.985 }}
                        transition={SPRING_SNAPPY}
                        disabled={isBusy}
                        onClick={onInstallUpdate}
                        className="w-full min-h-[54px] rounded-full font-display font-bold text-[15px] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                        style={{
                          backgroundColor: 'var(--md-primary)',
                          color: 'var(--md-on-primary)',
                        }}
                      >
                        <Download className="w-4 h-4" strokeWidth={2.4} />
                        <span>
                          {phase === 'downloading'
                            ? `Downloading ${progress}%`
                            : phase === 'installing' || phase === 'ready_to_install'
                              ? 'Installing update...'
                              : appDetails.isNativeAndroid && release?.apkUrl
                                ? `Download & install ${release.tagName}`
                                : `Download ${release?.tagName ?? 'APK'}`}
                        </span>
                      </motion.button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={onCheckNow}
                        className="w-full min-h-[44px] rounded-full text-[13px] font-semibold text-[var(--md-on-surface-variant)] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${phase === 'checking' ? 'animate-spin' : ''}`} />
                        <span>Re-check GitHub releases</span>
                      </button>
                    </>
                  ) : (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.985 }}
                      transition={SPRING_SNAPPY}
                      disabled={isBusy}
                      onClick={onCheckNow}
                      className="w-full min-h-[52px] rounded-full font-display font-bold text-[15px] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
                      style={{
                        backgroundColor: justVerifiedUpToDate
                          ? 'var(--md-surface-container-high)'
                          : 'var(--md-primary)',
                        color: justVerifiedUpToDate
                          ? 'var(--md-collect-fg)'
                          : 'var(--md-on-primary)',
                      }}
                    >
                      {phase === 'checking' ? (
                        <RefreshCw className="w-4 h-4 animate-spin" strokeWidth={2.4} />
                      ) : justVerifiedUpToDate ? (
                        <Check className="w-4 h-4" strokeWidth={2.6} />
                      ) : (
                        <RefreshCw className="w-4 h-4" strokeWidth={2.4} />
                      )}
                      <span>
                        {phase === 'checking'
                          ? 'Checking GitHub...'
                          : justVerifiedUpToDate
                            ? `Up to date · v${appDetails.versionName}`
                            : phase === 'error'
                              ? 'Couldn’t reach GitHub · Retry'
                              : 'Check for updates'}
                      </span>
                    </motion.button>
                  )}
                </div>
              </div>
            </>
          )}
        </MotionSheet>
      )}
    </AnimatePresence>
  );
});

UpdateSheet.displayName = 'UpdateSheet';
