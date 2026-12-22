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
  version: '1.1.9',
  versionCode: 11,
  githubRepo: 'ManasSoni-2009/expend',
  supportEmail: 'manassoni009@gmail.com',
} as const;

export const CURRENT_RELEASE_NOTES_MD = `### What's new in v1.1.9 (Locked Math Engine)
- **Fixed Simplified Relay Settlements:** Settling a simplified group transfer in **Simplify tabs** now atomically rewrites its connected component under one shared Undo group before recording the payment—preventing 1-on-1 balances from overshooting (e.g., \`Settled up −₹44.50 → You owe ₹35\`).
- **Crystal-Clear Post-Settlement Math:** \`FriendDrawer\`, WhatsApp notes, and Receipt PNGs now display **exact prior-balance cause** (\`+₹9.50 before −₹44.50 settled\`), explicit **\`Total +X vs −Y\`** reconciliation, accurate **\`₹48 of ₹55 offset\`** bar labels, and **\`Earlier (₹35 carried)\`** dividers (never mislabeling an unpaid carryover as *settled*).
- **Exact Integer-Paise Engine & Hard Lock:** Unified all inclusion checks and \`InsightsView\` sorting onto exact paise + epoch timestamps, added inline backdate warnings in **Log expense**, sanitized JSON imports, added \`src/engine/mathInvariants.ts\`, and locked all **12 accounting invariants** behind a **600-step multi-party fuzz test suite**.
- **One-Time Apology Notice:** Shown once in \`v1.1.9\` strictly for users who already have saved expenses or settlements.`;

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
