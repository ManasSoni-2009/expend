/**
 * Release & branding metadata for expend.
 * Linked directly to ManasSoni-2009/expend on GitHub Releases.
 */
export const APP_BRAND = {
  name: 'expend',
  tagline: 'Personal spend & friend tabs, simplified.',
  packageName: 'com.expend.app',
  version: '1.0.0',
  versionCode: 1,
  githubRepo: 'ManasSoni-2009/expend',
} as const;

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
