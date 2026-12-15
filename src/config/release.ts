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
  version: '1.1.4',
  versionCode: 6,
  githubRepo: 'ManasSoni-2009/expend',
} as const;

/**
 * Connected Firebase project: Expend (`expend-ef2a8`).
 * Android APK overrides googleClientId/apiKey/appId cleanly via strings.xml.
 */
export const FIREBASE_CONFIG: FirebaseRuntimeConfig = {
  apiKey: 'AIzaSyAzRuA-H8CAXRv98uEOlKLa_1vH9DzA-VM',
  authDomain: 'expend-ef2a8.firebaseapp.com',
  projectId: 'expend-ef2a8',
  appId: '1:1012746774939:web:e5423a6acb01e77959993e',
  googleClientId: '1012746774939-5dbmt9cfho28eqn58aicrmf4lpd6aas7.apps.googleusercontent.com',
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
