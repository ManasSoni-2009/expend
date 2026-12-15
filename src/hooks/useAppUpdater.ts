import { useCallback, useEffect, useRef, useState } from 'react';
import { getReleasesPageUrl, resolveReleaseRepo } from '../config/release';
import {
  fetchLatestReleaseWeb,
  getInstalledAppDetails,
  isReleaseNewerThan,
  normalizeCachedReleaseForInstalled,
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
const AUTO_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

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

  // Sync native bridge events (`checkForUpdates`, `downloadAndInstallUpdate`, notification tap)
  useEffect(() => {
    window.__expendOnUpdateEvent = (payload: NativeUpdateEventPayload) => {
      if (!payload) return;
      setPhase(payload.phase);
      if (typeof payload.progress === 'number') {
        setProgress(payload.progress);
      }
      if (payload.error) {
        setError(payload.error);
        if (manualCheckRef.current) {
          onShowInfo(payload.error);
          manualCheckRef.current = false;
        }
      } else if (payload.phase !== 'checking') {
        setError(null);
      }

      if (payload.release) {
        const latestDetails = getInstalledAppDetails();
        setAppDetails(latestDetails);
        const normalized = normalizeCachedReleaseForInstalled(
          payload.release,
          latestDetails.versionName,
        );
        setRelease(normalized);
        if (normalized && !normalized.isUpdateAvailable && payload.phase === 'available') {
          setPhase('up_to_date');
        }
        const now = new Date().toISOString();
        setLastCheckedAt(now);
        try {
          if (normalized) {
            window.localStorage.setItem(KEY_CACHED_RELEASE, JSON.stringify(normalized));
          }
          window.localStorage.setItem(KEY_LAST_CHECKED, now);
        } catch {
          // Ignore quota issues
        }
      } else if (payload.phase === 'installed') {
        const latestDetails = getInstalledAppDetails();
        setAppDetails(latestDetails);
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
      } else if (payload.phase === 'up_to_date') {
        const latestDetails = getInstalledAppDetails();
        setAppDetails(latestDetails);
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
        if (manualCheckRef.current) {
          onShowInfo('You are up to date');
          manualCheckRef.current = false;
        }
      }

      if (payload.phase === 'available' && manualCheckRef.current) {
        manualCheckRef.current = false;
      }
    };

    window.__expendOpenUpdates = () => {
      onOpenUpdatesSheet();
    };

    return () => {
      delete window.__expendOnUpdateEvent;
      delete window.__expendOpenUpdates;
    };
  }, [onOpenUpdatesSheet, onShowInfo]);

  const checkForUpdates = useCallback(
    async (manual = true) => {
      const latestDetails = getInstalledAppDetails();
      setAppDetails(latestDetails);
      const repoSlug = resolveReleaseRepo(latestDetails.githubRepo);

      if (!repoSlug || !repoSlug.includes('/')) {
        if (manual) {
          setPhase('error');
          setError('GitHub release feed not linked yet');
          onShowInfo('GitHub release feed not linked yet');
        }
        return;
      }

      manualCheckRef.current = manual;
      setError(null);
      setPhase('checking');

      const nativeBridge = window.ExpendNativeBridge;
      if (nativeBridge?.checkForUpdates) {
        nativeBridge.checkForUpdates(repoSlug, notificationsEnabled);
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
          if (manual) onShowInfo('You are up to date');
          return;
        }

        setRelease(info);
        try {
          window.localStorage.setItem(KEY_CACHED_RELEASE, JSON.stringify(info));
        } catch {
          // Ignore storage errors
        }

        if (info.isUpdateAvailable) {
          setPhase('available');
          if (
            notificationsEnabled &&
            typeof Notification !== 'undefined' &&
            Notification.permission === 'granted'
          ) {
            try {
              new Notification(`expend ${info.tagName} available`, {
                body: 'A new release is ready on GitHub.',
                icon: './icons/icon-192.png',
              });
            } catch {
              // Ignore restricted notification context
            }
          }
        } else {
          setPhase('up_to_date');
          if (manual) onShowInfo('You are up to date');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to check GitHub releases';
        setPhase('error');
        setError(msg);
        if (manual) onShowInfo(msg);
      }
    },
    [notificationsEnabled, onShowInfo],
  );

  // Re-validate installed version whenever the app foregrounds (e.g. immediately after APK upgrade)
  useEffect(() => {
    const syncInstalledState = () => {
      const latest = getInstalledAppDetails();
      setAppDetails(latest);
      setRelease((prev) => normalizeCachedReleaseForInstalled(prev, latest.versionName));
      try {
        const prevVer = window.localStorage.getItem(KEY_LAST_INSTALLED_VERSION);
        const prevCode = window.localStorage.getItem(KEY_LAST_INSTALLED_CODE);
        if (
          (prevVer && prevVer !== latest.versionName) ||
          (prevCode && prevCode !== String(latest.versionCode))
        ) {
          window.localStorage.removeItem(KEY_CACHED_RELEASE);
          window.localStorage.removeItem(KEY_LAST_CHECKED);
          window.localStorage.removeItem(KEY_DISMISSED_TAG);
          setLastCheckedAt(null);
          setPhase('up_to_date');
        }
        window.localStorage.setItem(KEY_LAST_INSTALLED_VERSION, latest.versionName);
        window.localStorage.setItem(KEY_LAST_INSTALLED_CODE, String(latest.versionCode));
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
  }, []);

  // Subtle delayed background check on app launch (respects 6h interval & user opt-out)
  useEffect(() => {
    if (!autoCheckEnabled) return;
    const repoSlug = resolveReleaseRepo();
    if (!repoSlug || !repoSlug.includes('/')) return;

    const lastMs = lastCheckedAt ? Date.parse(lastCheckedAt) : 0;
    const elapsed = Number.isFinite(lastMs) ? Date.now() - lastMs : AUTO_CHECK_INTERVAL_MS;
    if (elapsed < AUTO_CHECK_INTERVAL_MS) return;

    const timer = window.setTimeout(() => {
      void checkForUpdates(false);
    }, 2400);

    return () => window.clearTimeout(timer);
  }, [autoCheckEnabled, lastCheckedAt, checkForUpdates]);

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
