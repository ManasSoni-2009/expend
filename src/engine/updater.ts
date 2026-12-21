import { APP_BRAND, getLatestReleaseApiUrl, getReleasesPageUrl, resolveReleaseRepo } from '../config/release';

export interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

export interface GitHubReleaseApiPayload {
  tag_name?: string;
  name?: string;
  body?: string;
  published_at?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAsset[];
}

export interface ReleaseInfo {
  tagName: string;
  version: string;
  releaseName: string;
  body: string;
  publishedAt: string;
  htmlUrl: string;
  apkUrl: string;
  apkName: string;
  apkSizeBytes: number;
  isUpdateAvailable: boolean;
}

export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'available'
  | 'downloading'
  | 'installing'
  | 'ready_to_install'
  | 'installed'
  | 'permission_required'
  | 'error';

export interface NativeUpdateEventPayload {
  phase: UpdatePhase;
  progress?: number;
  error?: string;
  release?: ReleaseInfo;
}

export function normalizeSemver(version: string): [number, number, number] {
  const clean = version.trim().replace(/^[vV]/, '').split('-')[0] ?? '';
  const parts = clean.split('.');
  const toInt = (val: string | undefined) => {
    const digits = (val ?? '').replace(/[^0-9]/g, '');
    return digits ? parseInt(digits, 10) : 0;
  };
  return [toInt(parts[0]), toInt(parts[1]), toInt(parts[2])];
}

/**
 * Returns > 0 if `a > b`, < 0 if `a < b`, 0 if equal.
 */
export function compareSemver(a: string, b: string): number {
  const pa = normalizeSemver(a);
  const pb = normalizeSemver(b);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

export function parseGitHubReleasePayload(
  payload: GitHubReleaseApiPayload,
  currentVersion: string,
  repoSlug: string,
): ReleaseInfo {
  const tagName = (payload.tag_name ?? '').trim();
  const version = tagName.replace(/^[vV]/, '');
  const assets = Array.isArray(payload.assets) ? payload.assets : [];
  const apkAsset =
    assets.find((a) => a.name.toLowerCase().endsWith('.apk')) ?? null;

  return {
    tagName,
    version,
    releaseName: (payload.name ?? tagName) || `v${version}`,
    body: (payload.body ?? '').trim(),
    publishedAt: payload.published_at ?? '',
    htmlUrl: payload.html_url || getReleasesPageUrl(repoSlug),
    apkUrl: apkAsset?.browser_download_url ?? '',
    apkName: apkAsset?.name ?? '',
    apkSizeBytes: apkAsset?.size ?? 0,
    isUpdateAvailable:
      Boolean(version) && compareSemver(version, currentVersion) > 0,
  };
}

export function isReleaseNewerThan(
  release: Pick<ReleaseInfo, 'version' | 'tagName'> | null | undefined,
  installedVersion: string,
): boolean {
  if (!release) return false;
  const candidate = (release.version || release.tagName || '').trim();
  if (!candidate) return false;
  return compareSemver(candidate, installedVersion) > 0;
}

export function normalizeCachedReleaseForInstalled(
  cached: ReleaseInfo | null,
  installedVersion: string,
): ReleaseInfo | null {
  if (!cached) return null;
  const version = (cached.version || cached.tagName || '').trim().replace(/^[vV]/, '');
  const isNewer = Boolean(version) && compareSemver(version, installedVersion) > 0;
  return {
    ...cached,
    version,
    isUpdateAvailable: isNewer,
  };
}

export function resolveNativeUpdatePayload(
  payload: NativeUpdateEventPayload,
  installedVersion: string,
): {
  normalizedRelease: ReleaseInfo | null;
  resolvedPhase: UpdatePhase;
  hasUpdate: boolean;
} {
  const normalizedRelease = payload.release
    ? normalizeCachedReleaseForInstalled(payload.release, installedVersion)
    : null;
  const hasUpdate = isReleaseNewerThan(normalizedRelease, installedVersion);

  let resolvedPhase: UpdatePhase = payload.phase;
  if (
    normalizedRelease &&
    (payload.phase === 'available' || payload.phase === 'up_to_date')
  ) {
    resolvedPhase = hasUpdate ? 'available' : 'up_to_date';
  }

  return {
    normalizedRelease,
    resolvedPhase,
    hasUpdate,
  };
}

export function formatReleaseBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getInstalledAppDetails(): {
  versionName: string;
  versionCode: number;
  packageName: string;
  githubRepo: string;
  isNativeAndroid: boolean;
  canInstallPackages: boolean;
  notificationsAllowed: boolean;
  sdkInt?: number;
} {
  if (typeof window !== 'undefined' && window.ExpendNativeBridge?.getAppInfo) {
    try {
      const parsed = JSON.parse(window.ExpendNativeBridge.getAppInfo()) as {
        packageName?: string;
        versionName?: string;
        versionCode?: number;
        githubRepo?: string;
        canInstallPackages?: boolean;
        notificationsAllowed?: boolean;
        sdkInt?: number;
      };
      return {
        packageName: parsed.packageName || APP_BRAND.packageName,
        versionName: parsed.versionName || APP_BRAND.version,
        versionCode: parsed.versionCode || APP_BRAND.versionCode,
        githubRepo: resolveReleaseRepo(parsed.githubRepo),
        isNativeAndroid: true,
        canInstallPackages: Boolean(parsed.canInstallPackages),
        notificationsAllowed: Boolean(parsed.notificationsAllowed),
        sdkInt: typeof parsed.sdkInt === 'number' ? parsed.sdkInt : undefined,
      };
    } catch {
      // Fallback below
    }
  }
  return {
    packageName: APP_BRAND.packageName,
    versionName: APP_BRAND.version,
    versionCode: APP_BRAND.versionCode,
    githubRepo: resolveReleaseRepo(),
    isNativeAndroid: false,
    canInstallPackages: false,
    notificationsAllowed:
      typeof Notification !== 'undefined' ? Notification.permission === 'granted' : false,
  };
}

export async function fetchLatestReleaseWeb(
  repoSlug: string,
  currentVersion: string,
): Promise<ReleaseInfo | null> {
  if (!repoSlug || !repoSlug.includes('/')) {
    return null;
  }
  const res = await fetch(getLatestReleaseApiUrl(repoSlug), {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(`GitHub check failed (HTTP ${res.status})`);
  }
  const json = (await res.json()) as GitHubReleaseApiPayload;
  return parseGitHubReleasePayload(json, currentVersion, repoSlug);
}
