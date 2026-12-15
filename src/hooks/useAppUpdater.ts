import { useCallback, useEffect, useRef, useState } from 'react';
import { getReleasesPageUrl, resolveReleaseRepo } from '../config/release';
import {
  fetchLatestReleaseWeb,
  getInstalledAppDetails,
  isReleaseNewerThan,
  normalizeCachedReleaseForInstalled,
  resolveNativeUpdatePayload,
  type NativeUpdateEventPayload,
  type ReleaseInfo,
  type UpdatePhase,
} from '../engine/updater';
import { triggerHaptic } from '../design/haptics';

const KEY_LAST_CHECKED = 'expend_update_last_checked';
const KEY_CACHED_RELEASE = 'expend_cached_release';
const KEY_DISMISSED_TAG = 'expend_dismissed_release_tag';
const KEY_LAST_INSTALLED_VERSION = 'expend_last_installed_version';
const KEY_LAST_INSTALLED_CODE = 'expend_last_installed_code';
const COLD_START_MIN_GAP_MS = 60 * 1000;
const RESUME_CHECK_INTERVAL_MS = 15 * 60 * 1000;
const VERIFY_BADGE_RESET_MS = 4000;

declare global {
  interface Window {
    __expendOnUpdateEvent?: (payload: NativeUpdateEventPayload) => void;
    __expendOpenUpdates?: () => void;
  }
}

interface UseAppUpdaterOptions {
  autoCheckEnabled: boolean;
  notificationsEnabled: boolean;
  onOpenUpdatesSheet: () => void;
  onShowInfo: (msg: string) => void;
}

export function useAppUpdater({
  autoCheckEnabled,
  notificationsEnabled,
  onOpenUpdatesSheet,
  onShowInfo,
}: UseAppUpdaterOptions) {
  const [appDetails, setAppDetails] = useState(() => getInstalledAppDetails());
  const [phase, setPhase] = useState<UpdatePhase>('idle');
  const [progress, setProgress] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [justVerifiedUpToDate, setJustVerifiedUpToDate] = useState<boolean>(false);

  const [release, setRelease] = useState<ReleaseInfo | null>(() => {
    try {
      const current = getInstalledAppDetails();
      const prevVer = window.localStorage.getItem(KEY_LAST_INSTALLED_VERSION);
      const prevCode = window.localStorage.getItem(KEY_LAST_INSTALLED_CODE);
      const upgraded =
        (prevVer !== null && prevVer !== current.versionName) ||
        (prevCode !== null && prevCode !== String(current.versionCode));

      if (upgraded) {
        window.localStorage.removeItem(KEY_CACHED_RELEASE);
        window.localStorage.removeItem(KEY_LAST_CHECKED);
        window.localStorage.removeItem(KEY_DISMISSED_TAG);
        window.localStorage.setItem(KEY_LAST_INSTALLED_VERSION, current.versionName);
        window.localStorage.setItem(KEY_LAST_INSTALLED_CODE, String(current.versionCode));
        return null;
      }

      if (prevVer === null || prevCode === null) {
        window.localStorage.setItem(KEY_LAST_INSTALLED_VERSION, current.versionName);
        window.localStorage.setItem(KEY_LAST_INSTALLED_CODE, String(current.versionCode));
      }

      const raw = window.localStorage.getItem(KEY_CACHED_RELEASE);
      if (!raw) return null;
      return normalizeCachedReleaseForInstalled(JSON.parse(raw) as ReleaseInfo, current.versionName);
    } catch {
      return null;
    }
  });

  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(KEY_LAST_CHECKED);
    } catch {
      return null;
    }
  });

  const [dismissedTag, setDismissedTag] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(KEY_DISMISSED_TAG);
    } catch {
      return null;
    }
  });

  const manualCheckRef = useRef(false);
  const didStartupCheckRef = useRef(false);
  const verifyTimerRef = useRef<number | null>(null);

  const markJustVerified = useCallback(() => {
    setJustVerifiedUpToDate(true);
    if (verifyTimerRef.current !== null) {
      window.clearTimeout(verifyTimerRef.current);
    }
    verifyTimerRef.current = window.setTimeout(() => {
      setJustVerifiedUpToDate(false);
      verifyTimerRef.current = null;
    }, VERIFY_BADGE_RESET_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (verifyTimerRef.current !== null) {
        window.clearTimeout(verifyTimerRef.current);
      }
    };
  }, []);

  // Sync native bridge events (`checkForUpdates`, `downloadAndInstallUpdate`, notification tap)
  useEffect(() => {
    window.__expendOnUpdateEvent = (payload: NativeUpdateEventPayload) => {
      if (!payload) return;
      const latestDetails = getInstalledAppDetails();
      setAppDetails(latestDetails);

      const { normalizedRelease, resolvedPhase } = resolveNativeUpdatePayload(
        payload,
        latestDetails.versionName,
      );
      const isManual = manualCheckRef.current;

      if (typeof payload.progress === 'number') {
        setProgress(payload.progress);
      }

      if (normalizedRelease) {
        setRelease(normalizedRelease);
        const now = new Date().toISOString();
        setLastCheckedAt(now);
        try {
          window.localStorage.setItem(KEY_CACHED_RELEASE, JSON.stringify(normalizedRelease));
          window.localStorage.setItem(KEY_LAST_CHECKED, now);
        } catch {
          // Ignore quota issues
        }
      }

      if (resolvedPhase === 'checking') {
        setError(null);
        setPhase('checking');
        return;
      }

      if (resolvedPhase === 'installed') {
        setPhase('installed');
        setError(null);
        setJustVerifiedUpToDate(false);
        setRelease((prev) =>
          normalizeCachedReleaseForInstalled(prev, latestDetails.versionName),
        );
        try {
          window.localStorage.removeItem(KEY_CACHED_RELEASE);
          window.localStorage.removeItem(KEY_LAST_CHECKED);
          window.localStorage.removeItem(KEY_DISMISSED_TAG);
          window.localStorage.setItem(KEY_LAST_INSTALLED_VERSION, latestDetails.versionName);
          window.localStorage.setItem(KEY_LAST_INSTALLED_CODE, String(latestDetails.versionCode));
        } catch {
          // Ignore storage issues
        }
        manualCheckRef.current = false;
        return;
      }

      if (resolvedPhase === 'error') {
        const msg = payload.error || 'Unable to reach GitHub';
        manualCheckRef.current = false;
        if (isManual) {
          setPhase('error');
          setError(msg);
          setJustVerifiedUpToDate(false);
          triggerHaptic('reject');
          onShowInfo(msg);
        } else {
          setPhase((prev) => (prev === 'checking' ? 'idle' : prev));
        }
        return;
      }

      if (resolvedPhase === 'up_to_date') {
        setPhase('up_to_date');
        setError(null);
        if (!normalizedRelease) {
          setRelease((prev) =>
            normalizeCachedReleaseForInstalled(prev, latestDetails.versionName),
          );
          const now = new Date().toISOString();
          setLastCheckedAt(now);
          try {
            window.localStorage.setItem(KEY_LAST_CHECKED, now);
          } catch {
            // Ignore quota issues
          }
        }
        if (isManual) {
          manualCheckRef.current = false;
          markJustVerified();
          triggerHaptic('confirm');
          onShowInfo(`expend v${latestDetails.versionName} is up to date`);
        }
        return;
      }

      if (resolvedPhase === 'available') {
        setPhase('available');
        setError(null);
        setJustVerifiedUpToDate(false);
        if (isManual) {
          manualCheckRef.current = false;
          setDismissedTag(null);
          try {
            window.localStorage.removeItem(KEY_DISMISSED_TAG);
          } catch {
            // Ignore storage issues
          }
          triggerHaptic('confirm');
          onShowInfo(
            normalizedRelease?.tagName
              ? `Update ${normalizedRelease.tagName} available`
              : 'New update available',
          );
        }
        return;
      }

      setPhase(resolvedPhase);
      if (payload.error) {
        setError(payload.error);
        if (isManual) {
          onShowInfo(payload.error);
          manualCheckRef.current = false;
        }
      } else {
        setError(null);
      }
    };

    window.__expendOpenUpdates = () => {
      onOpenUpdatesSheet();
    };

    return () => {
      delete window.__expendOnUpdateEvent;
      delete window.__expendOpenUpdates;
    };
  }, [markJustVerified, onOpenUpdatesSheet, onShowInfo]);

  const checkForUpdates = useCallback(
    async (manual = true) => {
      const latestDetails = getInstalledAppDetails();
      setAppDetails(latestDetails);
      const repoSlug = resolveReleaseRepo(latestDetails.githubRepo);

      if (!repoSlug || !repoSlug.includes('/')) {
        if (manual) {
          setPhase('error');
          setError('GitHub release feed not linked yet');
          triggerHaptic('reject');
          onShowInfo('GitHub release feed not linked yet');
        }
        return;
      }

      if (manual) {
        triggerHaptic('click');
        setJustVerifiedUpToDate(false);
      }
      manualCheckRef.current = manual;
      setError(null);
      setPhase('checking');

      if (window.ExpendNativeBridge?.checkForUpdates) {
        window.ExpendNativeBridge.checkForUpdates(repoSlug, notificationsEnabled);
        return;
      }

      try {
        const info = await fetchLatestReleaseWeb(repoSlug, latestDetails.versionName);
        const now = new Date().toISOString();
        setLastCheckedAt(now);
        try {
          window.localStorage.setItem(KEY_LAST_CHECKED, now);
        } catch {
          // Ignore storage errors
        }

        if (!info) {
          setRelease(null);
          setPhase('up_to_date');
          if (manual) {
            markJustVerified();
            triggerHaptic('confirm');
            onShowInfo(`expend v${latestDetails.versionName} is up to date`);
          }
          manualCheckRef.current = false;
          return;
        }

        const normalized = normalizeCachedReleaseForInstalled(info, latestDetails.versionName);
        setRelease(normalized);
        try {
          if (normalized) {
            window.localStorage.setItem(KEY_CACHED_RELEASE, JSON.stringify(normalized));
          }
        } catch {
          // Ignore storage errors
        }

        if (normalized?.isUpdateAvailable) {
          setPhase('available');
          setJustVerifiedUpToDate(false);
          if (manual) {
            setDismissedTag(null);
            try {
              window.localStorage.removeItem(KEY_DISMISSED_TAG);
            } catch {
              // Ignore storage issues
            }
            triggerHaptic('confirm');
            onShowInfo(`Update ${normalized.tagName} available`);
          }
          if (
            notificationsEnabled &&
            typeof Notification !== 'undefined' &&
            Notification.permission === 'granted'
          ) {
            try {
              new Notification(`expend ${normalized.tagName} available`, {
                body: 'A new release is ready on GitHub.',
                icon: './icons/icon-192.png',
              });
            } catch {
              // Ignore restricted notification context
            }
          }
        } else {
          setPhase('up_to_date');
          if (manual) {
            markJustVerified();
            triggerHaptic('confirm');
            onShowInfo(`expend v${latestDetails.versionName} is up to date`);
          }
        }
        manualCheckRef.current = false;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to check GitHub releases';
        manualCheckRef.current = false;
        if (manual) {
          setPhase('error');
          setError(msg);
          triggerHaptic('reject');
          onShowInfo(msg);
        } else {
          setPhase('idle');
        }
      }
    },
    [markJustVerified, notificationsEnabled, onShowInfo],
  );

  // Re-validate installed version whenever the app foregrounds & refresh after idle gap
  useEffect(() => {
    const syncInstalledState = () => {
      const latest = getInstalledAppDetails();
      setAppDetails(latest);
      setRelease((prev) => normalizeCachedReleaseForInstalled(prev, latest.versionName));
      try {
        const prevVer = window.localStorage.getItem(KEY_LAST_INSTALLED_VERSION);
        const prevCode = window.localStorage.getItem(KEY_LAST_INSTALLED_CODE);
        const upgraded =
          (prevVer && prevVer !== latest.versionName) ||
          (prevCode && prevCode !== String(latest.versionCode));
        if (upgraded) {
          window.localStorage.removeItem(KEY_CACHED_RELEASE);
          window.localStorage.removeItem(KEY_LAST_CHECKED);
          window.localStorage.removeItem(KEY_DISMISSED_TAG);
          setLastCheckedAt(null);
          setPhase('up_to_date');
        }
        window.localStorage.setItem(KEY_LAST_INSTALLED_VERSION, latest.versionName);
        window.localStorage.setItem(KEY_LAST_INSTALLED_CODE, String(latest.versionCode));

        if (!upgraded && autoCheckEnabled) {
          const checkedStr = window.localStorage.getItem(KEY_LAST_CHECKED);
          const lastMs = checkedStr ? Date.parse(checkedStr) : 0;
          const elapsed = Number.isFinite(lastMs) ? Date.now() - lastMs : RESUME_CHECK_INTERVAL_MS;
          if (elapsed >= RESUME_CHECK_INTERVAL_MS) {
            void checkForUpdates(false);
          }
        }
      } catch {
        // Ignore storage errors
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncInstalledState();
    };
    window.addEventListener('focus', syncInstalledState);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', syncInstalledState);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [autoCheckEnabled, checkForUpdates]);

  // Dedicated cold-start update check (~650ms after boot, never blocked by 6h cooldown)
  useEffect(() => {
    if (!autoCheckEnabled || didStartupCheckRef.current) return;
    const repoSlug = resolveReleaseRepo();
    if (!repoSlug || !repoSlug.includes('/')) return;
    didStartupCheckRef.current = true;

    let skipColdBurst = false;
    try {
      const lastStr = window.localStorage.getItem(KEY_LAST_CHECKED);
      const cachedRaw = window.localStorage.getItem(KEY_CACHED_RELEASE);
      const lastMs = lastStr ? Date.parse(lastStr) : 0;
      if (
        cachedRaw &&
        Number.isFinite(lastMs) &&
        Date.now() - lastMs < COLD_START_MIN_GAP_MS
      ) {
        skipColdBurst = true;
      }
    } catch {
      // Proceed cleanly
    }
    if (skipColdBurst) return;

    const timer = window.setTimeout(() => {
      void checkForUpdates(false);
    }, 650);

    return () => window.clearTimeout(timer);
  }, [autoCheckEnabled, checkForUpdates]);

  const installUpdate = useCallback(() => {
    if (!release) return;
    triggerHaptic('confirm');
    const nativeBridge = window.ExpendNativeBridge;

    if (nativeBridge?.downloadAndInstallUpdate && release.apkUrl) {
      setError(null);
      setProgress(0);
      nativeBridge.downloadAndInstallUpdate(release.apkUrl, release.version);
      return;
    }

    const targetUrl = release.apkUrl || release.htmlUrl;
    if (nativeBridge?.openExternalUrl) {
      nativeBridge.openExternalUrl(targetUrl);
    } else if (targetUrl) {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  }, [release]);

  const openGitHubReleases = useCallback(() => {
    const repoSlug = resolveReleaseRepo(appDetails.githubRepo);
    const url = release?.htmlUrl || (repoSlug ? getReleasesPageUrl(repoSlug) : '');
    if (!url) return;
    if (window.ExpendNativeBridge?.openExternalUrl) {
      window.ExpendNativeBridge.openExternalUrl(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }, [appDetails.githubRepo, release?.htmlUrl]);

  const requestNotifyPermission = useCallback(async () => {
    triggerHaptic('click');
    if (window.ExpendNativeBridge?.requestNotificationPermission) {
      window.ExpendNativeBridge.requestNotificationPermission();
      window.setTimeout(() => setAppDetails(getInstalledAppDetails()), 700);
      return;
    }
    if (typeof Notification !== 'undefined' && Notification.requestPermission) {
      await Notification.requestPermission();
      setAppDetails(getInstalledAppDetails());
    }
  }, []);

  const dismissBanner = useCallback(() => {
    if (!release?.tagName) return;
    triggerHaptic('tick');
    setDismissedTag(release.tagName);
    try {
      window.localStorage.setItem(KEY_DISMISSED_TAG, release.tagName);
    } catch {
      // Ignore storage errors
    }
  }, [release?.tagName]);

  const hasUpdate = isReleaseNewerThan(release, appDetails.versionName);
  const showBanner = hasUpdate && release?.tagName !== dismissedTag;

  return {
    appDetails,
    phase,
    progress,
    error,
    justVerifiedUpToDate,
    release,
    lastCheckedAt,
    hasUpdate,
    showBanner,
    checkForUpdates,
    installUpdate,
    openGitHubReleases,
    requestNotifyPermission,
    dismissBanner,
  };
}
