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
  version: '1.1.8',
  versionCode: 10,
  githubRepo: 'ManasSoni-2009/expend',
  supportEmail: 'manassoni009@gmail.com',
} as const;

export const CURRENT_RELEASE_NOTES_MD = `### What's new in v1.1.8
- **Polished About & Changelog:** Structured release notes inside Preferences with one-tap **Star repo** and pre-filled **Issues & suggestions** links.
- **Optional Rating & Feedback:** Private, zero-nag 1–5 star rating sheet with topic tags and explicit consent before attaching app info.
- **Editorial Receipt Cards v2:** Redesigned Friend and Group PNG receipts with single-surface matte cards, perforation rules, monogram avatars, and complete partial-settlement math.
- **Fluid Preferences & Play Quality:** Smooth grid accordions, gliding currency pill, animated theme swatch rings, \`prefers-reduced-motion\` support, pinch-zoom accessibility, and OAuth token Auto Backup exclusion.`;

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

export function getRepoUrl(repoSlug: string): string {
  return `https://github.com/${repoSlug}`;
}

export function getIssuesPageUrl(repoSlug: string): string {
  return `https://github.com/${repoSlug}/issues`;
}

export function getIssueNewUrl(
  repoSlug: string,
  params?: {
    title?: string;
    body?: string;
    labels?: string[];
  },
): string {
  const base = `https://github.com/${repoSlug}/issues/new`;
  if (!params) return base;
  const query = new URLSearchParams();
  if (params.title?.trim()) query.set('title', params.title.trim());
  if (params.body?.trim()) query.set('body', params.body.trim());
  if (params.labels && params.labels.length > 0) {
    query.set('labels', params.labels.join(','));
  }
  const qs = query.toString();
  return qs ? `${base}?${qs}` : base;
}

export function getPrivacyPolicyUrl(repoSlug: string): string {
  return `https://github.com/${repoSlug}/blob/main/docs/PRIVACY_POLICY.md`;
}

export function getLatestReleaseApiUrl(repoSlug: string): string {
  return `https://api.github.com/repos/${repoSlug}/releases/latest`;
}

export function getReleasesPageUrl(repoSlug: string): string {
  return `https://github.com/${repoSlug}/releases`;
}

export function openSafeExternalUrl(url: string): void {
  if (!url) return;
  const trimmed = url.trim();
  if (trimmed.startsWith('mailto:')) {
    const bridge =
      typeof window !== 'undefined'
        ? (window.ExpendNativeBridge ?? window.TabNativeBridge)
        : undefined;
    if (bridge?.openMailto) {
      bridge.openMailto(trimmed);
      return;
    }
    if (typeof window !== 'undefined') {
      window.location.href = trimmed;
    }
    return;
  }
  if (!trimmed.startsWith('https://')) return;
  const bridge =
    typeof window !== 'undefined'
      ? (window.ExpendNativeBridge ?? window.TabNativeBridge)
      : undefined;
  if (bridge?.openExternalUrl) {
    bridge.openExternalUrl(trimmed);
  } else if (typeof window !== 'undefined') {
    window.open(trimmed, '_blank', 'noopener,noreferrer');
  }
}
