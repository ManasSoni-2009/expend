import { describe, expect, it } from 'vitest';
import {
  compareSemver,
  formatReleaseBytes,
  isReleaseNewerThan,
  normalizeCachedReleaseForInstalled,
  parseGitHubReleasePayload,
  resolveNativeUpdatePayload,
} from '../src/engine/updater';

describe('GitHub Releases Auto-Updater Engine', () => {
  it('compares semantic versions across major, minor, and patch numbers', () => {
    expect(compareSemver('v1.1.0', '1.0.0')).toBeGreaterThan(0);
    expect(compareSemver('v2.0.0', 'v1.9.9')).toBeGreaterThan(0);
    expect(compareSemver('1.0.1', '1.0.0')).toBeGreaterThan(0);
    expect(compareSemver('v1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('v0.9.9', '1.0.0')).toBeLessThan(0);
  });

  it('extracts .apk release asset metadata and determines availability', () => {
    const newer = parseGitHubReleasePayload(
      {
        tag_name: 'v1.2.0',
        name: 'expend v1.2.0',
        body: '- Added group simplification\n- Android OTA updates',
        published_at: '2026-12-20T10:00:00Z',
        html_url: 'https://github.com/example/expend/releases/tag/v1.2.0',
        assets: [
          {
            name: 'SHA256SUMS.txt',
            browser_download_url: 'https://example.com/SHA256SUMS.txt',
            size: 128,
          },
          {
            name: 'expend-v1.2.0.apk',
            browser_download_url: 'https://github.com/example/expend/releases/download/v1.2.0/expend-v1.2.0.apk',
            size: 1572864,
          },
        ],
      },
      '1.0.0',
      'example/expend',
    );

    expect(newer.isUpdateAvailable).toBe(true);
    expect(newer.version).toBe('1.2.0');
    expect(newer.apkName).toBe('expend-v1.2.0.apk');
    expect(newer.apkUrl).toContain('.apk');
    expect(formatReleaseBytes(newer.apkSizeBytes)).toBe('1.5 MB');

    const same = parseGitHubReleasePayload(
      { tag_name: 'v1.0.0', assets: [] },
      '1.0.0',
      'example/expend',
    );
    expect(same.isUpdateAvailable).toBe(false);
  });

  it('clears stale cached update flags once installed version reaches or exceeds release version', () => {
    const staleCached = parseGitHubReleasePayload(
      {
        tag_name: 'v1.1.3',
        name: 'expend v1.1.3',
        body: 'Bug fixes',
        assets: [
          {
            name: 'expend-v1.1.3.apk',
            browser_download_url: 'https://example.com/expend-v1.1.3.apk',
            size: 4000000,
          },
        ],
      },
      '1.1.2',
      'example/expend',
    );

    expect(staleCached.isUpdateAvailable).toBe(true);
    expect(isReleaseNewerThan(staleCached, '1.1.2')).toBe(true);

    const afterUpgradeSame = normalizeCachedReleaseForInstalled(staleCached, '1.1.3');
    expect(afterUpgradeSame?.isUpdateAvailable).toBe(false);
    expect(isReleaseNewerThan(afterUpgradeSame, '1.1.3')).toBe(false);

    const afterUpgradeNewer = normalizeCachedReleaseForInstalled(staleCached, '1.1.4');
    expect(afterUpgradeNewer?.isUpdateAvailable).toBe(false);
    expect(isReleaseNewerThan(afterUpgradeNewer, '1.1.4')).toBe(false);
  });

  it('resolves native up_to_date events cleanly even when payload.release is attached', () => {
    const latestRel = parseGitHubReleasePayload(
      { tag_name: 'v1.1.5', name: 'expend v1.1.5', assets: [] },
      '1.1.5',
      'example/expend',
    );

    const upToDateRes = resolveNativeUpdatePayload(
      { phase: 'up_to_date', release: latestRel },
      '1.1.5',
    );
    expect(upToDateRes.resolvedPhase).toBe('up_to_date');
    expect(upToDateRes.hasUpdate).toBe(false);
    expect(upToDateRes.normalizedRelease?.isUpdateAvailable).toBe(false);

    const availableRes = resolveNativeUpdatePayload(
      { phase: 'up_to_date', release: { ...latestRel, tagName: 'v1.1.6', version: '1.1.6' } },
      '1.1.5',
    );
    expect(availableRes.resolvedPhase).toBe('available');
    expect(availableRes.hasUpdate).toBe(true);
  });
});
