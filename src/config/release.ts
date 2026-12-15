/**
 * Release, branding, and Firebase + Google Drive sync configuration for expend.
 */
export interface FirebaseRuntimeConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  googleClientId: string;
}

export const APP_BRAND = {
  name: 'expend',
  tagline: 'Personal spend & friend tabs, simplified.',
  packageName: 'com.expend.app',
  version: '1.1.0',
  versionCode: 2,
  githubRepo: 'ManasSoni-2009/expend',
} as const;

/**
 * Populated during Firebase project provisioning (`Expend`).
 * Override values can also be injected at native runtime via strings.xml.
 */
export const FIREBASE_CONFIG: FirebaseRuntimeConfig = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  appId: '',
  googleClientId: '',
};

export function resolveFirebaseConfig(): FirebaseRuntimeConfig {
  let merged: FirebaseRuntimeConfig = { ...FIREBASE_CONFIG };

  if (typeof window !== 'undefined') {
    const rawInfo = window.ExpendNativeBridge?.getAppInfo?.();
    if (rawInfo) {
      try {
        const parsed = JSON.parse(rawInfo) as Partial<{
          firebaseApiKey: string;
          firebaseAuthDomain: string;
          firebaseProjectId: string;
          firebaseAppId: string;
          googleClientId: string;
        }>;
        merged = {
          apiKey: parsed.firebaseApiKey || merged.apiKey,
          authDomain: parsed.firebaseAuthDomain || merged.authDomain,
          projectId: parsed.firebaseProjectId || merged.projectId,
          appId: parsed.firebaseAppId || merged.appId,
          googleClientId: parsed.googleClientId || merged.googleClientId,
        };
      } catch {
        // Ignore malformed bridge metadata
      }
    }
  }

  return merged;
}

export function isFirebaseSyncConfigured(cfg = resolveFirebaseConfig()): boolean {
  return Boolean(cfg.apiKey.trim() && cfg.projectId.trim() && cfg.googleClientId.trim());
}

export function resolveReleaseRepo(overrideRepo?: string | null): string {
  const fromOverride = overrideRepo?.trim();
  if (fromOverride && fromOverride.includes('/')) {
    return fromOverride;
  }
  if (typeof window !== 'undefined') {
    const rawInfo = window.ExpendNativeBridge?.getAppInfo?.();
    if (rawInfo) {
      try {
        const parsed = JSON.parse(rawInfo) as { githubRepo?: string };
        if (parsed.githubRepo && parsed.githubRepo.includes('/')) {
          return parsed.githubRepo.trim();
        }
      } catch {
        // Ignore malformed bridge info
      }
    }
  }
  return APP_BRAND.githubRepo;
}

export function getLatestReleaseApiUrl(repoSlug: string): string {
  return `https://api.github.com/repos/${repoSlug}/releases/latest`;
}

export function getReleasesPageUrl(repoSlug: string): string {
  return `https://github.com/${repoSlug}/releases`;
}
