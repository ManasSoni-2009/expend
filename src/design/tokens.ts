import type { ThemeId, ThemeMode, ThemePreference } from '../types/ledger';

export function resolveThemeMode(preference: ThemePreference): ThemeMode {
  if (preference === 'light' || preference === 'dark') return preference;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return 'dark';
}

export interface PaletteTokens {
  surface: string;
  surfaceDim: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
  onSurface: string;
  onSurfaceVariant: string;
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  errorContainer: string;
  onErrorContainer: string;
  oweFg: string;
  oweBg: string;
  collectFg: string;
  collectBg: string;
  meshA: string;
  meshB: string;
}

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  shortName: string;
  swatchPrimary: string;
  swatchSecondary: string;
  dark: PaletteTokens;
  light: PaletteTokens;
}

/**
 * Pure matte neutral surface ladder (Dark Mode).
 * Zero shiny overlays, zero muddy hue bleeding into base surfaces.
 */
const DARK_MATTE_SURFACES = {
  surface: '#0B0B0D',
  surfaceDim: '#070709',
  surfaceContainerLow: '#101014',
  surfaceContainer: '#141418',
  surfaceContainerHigh: '#1D1D23',
  surfaceContainerHighest: '#26262E',
  onSurface: '#F5F5F8',
  onSurfaceVariant: 'rgba(245, 245, 248, 0.58)',
} as const;

/**
 * Pure matte porcelain surface ladder (Light Mode).
 */
const LIGHT_MATTE_SURFACES = {
  surface: '#F6F5F8',
  surfaceDim: '#ECEBF2',
  surfaceContainerLow: '#F0EFF5',
  surfaceContainer: '#FFFFFF',
  surfaceContainerHigh: '#ECEBF2',
  surfaceContainerHighest: '#E2E0EC',
  onSurface: '#111114',
  onSurfaceVariant: 'rgba(17, 17, 20, 0.56)',
} as const;

/**
 * Strictly two restrained semantic money accents across the app.
 */
const DARK_SEMANTIC = {
  oweFg: '#F27D72',
  oweBg: 'rgba(242, 125, 114, 0.14)',
  collectFg: '#6DD6A5',
  collectBg: 'rgba(109, 214, 165, 0.14)',
} as const;

const LIGHT_SEMANTIC = {
  oweFg: '#C83E32',
  oweBg: '#FDECEB',
  collectFg: '#158056',
  collectBg: '#E7F7F0',
} as const;

export const THEME_DEFINITIONS: ThemeMeta[] = [
  {
    id: 'ios-liquid',
    name: 'iOS 27 Glass',
    shortName: 'Liquid',
    swatchPrimary: '#0A84FF',
    swatchSecondary: '#DCEEFF',
    dark: {
      surface: '#000000',
      surfaceDim: '#000000',
      surfaceContainerLow: '#111113',
      surfaceContainer: '#1C1C1E',
      surfaceContainerHigh: '#2C2C2E',
      surfaceContainerHighest: '#3A3A3C',
      onSurface: '#FFFFFF',
      onSurfaceVariant: 'rgba(235, 235, 245, 0.60)',
      primary: '#0A84FF',
      onPrimary: '#FFFFFF',
      primaryContainer: '#12263F',
      onPrimaryContainer: '#D6EBFF',
      secondaryContainer: '#2C2C2E',
      onSecondaryContainer: '#F2F2F7',
      tertiaryContainer: '#142E1D',
      onTertiaryContainer: '#72E391',
      errorContainer: 'rgba(255, 69, 58, 0.16)',
      onErrorContainer: '#FF453A',
      oweFg: '#FF453A',
      oweBg: 'rgba(255, 69, 58, 0.15)',
      collectFg: '#30D158',
      collectBg: 'rgba(48, 209, 88, 0.15)',
      meshA: '#0A84FF',
      meshB: '#64D2FF',
    },
    light: {
      surface: '#F2F2F7',
      surfaceDim: '#E5E5EA',
      surfaceContainerLow: '#F7F7FA',
      surfaceContainer: '#FFFFFF',
      surfaceContainerHigh: '#E9E9EE',
      surfaceContainerHighest: '#DCDCE2',
      onSurface: '#000000',
      onSurfaceVariant: 'rgba(60, 60, 67, 0.62)',
      primary: '#007AFF',
      onPrimary: '#FFFFFF',
      primaryContainer: '#E1F0FF',
      onPrimaryContainer: '#003A7A',
      secondaryContainer: '#E9E9EE',
      onSecondaryContainer: '#1C1C1E',
      tertiaryContainer: '#E2F6E7',
      onTertiaryContainer: '#1A6E31',
      errorContainer: '#FFE9E7',
      onErrorContainer: '#C8221A',
      oweFg: '#D70015',
      oweBg: 'rgba(255, 59, 48, 0.12)',
      collectFg: '#1D7D36',
      collectBg: 'rgba(52, 199, 89, 0.13)',
      meshA: '#007AFF',
      meshB: '#5AC8FA',
    },
  },
  {
    id: 'digital-lavender',
    name: 'Digital Lavender',
    shortName: 'Lavender',
    swatchPrimary: '#C9B8FF',
    swatchSecondary: '#251F3B',
    dark: {
      ...DARK_MATTE_SURFACES,
      primary: '#C9B8FF',
      onPrimary: '#0B0B0D',
      primaryContainer: '#251F3B',
      onPrimaryContainer: '#EAE2FF',
      secondaryContainer: '#1D1D23',
      onSecondaryContainer: '#DFD8F5',
      tertiaryContainer: '#251F3B',
      onTertiaryContainer: '#C9B8FF',
      errorContainer: 'rgba(242, 125, 114, 0.14)',
      onErrorContainer: '#F27D72',
      ...DARK_SEMANTIC,
      meshA: '#C9B8FF',
      meshB: '#A894F9',
    },
    light: {
      ...LIGHT_MATTE_SURFACES,
      primary: '#5B3CC4',
      onPrimary: '#FFFFFF',
      primaryContainer: '#EBE4FF',
      onPrimaryContainer: '#2B156E',
      secondaryContainer: '#EAE7F2',
      onSecondaryContainer: '#261F3D',
      tertiaryContainer: '#E7F7F0',
      onTertiaryContainer: '#158056',
      errorContainer: '#FDECEB',
      onErrorContainer: '#C83E32',
      ...LIGHT_SEMANTIC,
      meshA: '#5B3CC4',
      meshB: '#7759DE',
    },
  },
  {
    id: 'nothing-lucent',
    name: 'Lucent',
    shortName: 'Lucent',
    swatchPrimary: '#D71921',
    swatchSecondary: '#0D0D0D',
    dark: {
      surface: '#000000',
      surfaceDim: '#000000',
      surfaceContainerLow: '#080808',
      surfaceContainer: '#101010',
      surfaceContainerHigh: '#191919',
      surfaceContainerHighest: '#242424',
      onSurface: '#FFFFFF',
      onSurfaceVariant: 'rgba(255, 255, 255, 0.58)',
      primary: '#D71921',
      onPrimary: '#FFFFFF',
      primaryContainer: '#121212',
      onPrimaryContainer: '#FFFFFF',
      secondaryContainer: '#191919',
      onSecondaryContainer: '#E8E8E8',
      tertiaryContainer: '#1A1A1A',
      onTertiaryContainer: '#FFFFFF',
      errorContainer: 'rgba(215, 25, 33, 0.16)',
      onErrorContainer: '#FF4E55',
      oweFg: '#FF454C',
      oweBg: 'rgba(215, 25, 33, 0.14)',
      collectFg: '#F4F4F4',
      collectBg: 'rgba(255, 255, 255, 0.10)',
      meshA: '#D71921',
      meshB: '#FFFFFF',
    },
    light: {
      surface: '#F4F4F4',
      surfaceDim: '#EBEBEB',
      surfaceContainerLow: '#EFEFEF',
      surfaceContainer: '#FFFFFF',
      surfaceContainerHigh: '#E6E6E6',
      surfaceContainerHighest: '#DCDCDC',
      onSurface: '#0B0B0B',
      onSurfaceVariant: 'rgba(11, 11, 11, 0.58)',
      primary: '#D71921',
      onPrimary: '#FFFFFF',
      primaryContainer: '#FFFFFF',
      onPrimaryContainer: '#0B0B0B',
      secondaryContainer: '#E6E6E6',
      onSecondaryContainer: '#111111',
      tertiaryContainer: '#EAEAEA',
      onTertiaryContainer: '#0B0B0B',
      errorContainer: 'rgba(215, 25, 33, 0.10)',
      onErrorContainer: '#B8131A',
      oweFg: '#D71921',
      oweBg: 'rgba(215, 25, 33, 0.09)',
      collectFg: '#111111',
      collectBg: 'rgba(11, 11, 11, 0.07)',
      meshA: '#D71921',
      meshB: '#0B0B0B',
    },
  },
  {
    id: 'cobalt-mist',
    name: 'Cobalt Mist',
    shortName: 'Cobalt',
    swatchPrimary: '#9CCBFF',
    swatchSecondary: '#1A2B3D',
    dark: {
      ...DARK_MATTE_SURFACES,
      primary: '#9CCBFF',
      onPrimary: '#0B0B0D',
      primaryContainer: '#1A2B3D',
      onPrimaryContainer: '#D9ECFF',
      secondaryContainer: '#1D1D23',
      onSecondaryContainer: '#CEDCF0',
      tertiaryContainer: '#1A2B3D',
      onTertiaryContainer: '#9CCBFF',
      errorContainer: 'rgba(242, 125, 114, 0.14)',
      onErrorContainer: '#F27D72',
      ...DARK_SEMANTIC,
      meshA: '#9CCBFF',
      meshB: '#7AB4F5',
    },
    light: {
      ...LIGHT_MATTE_SURFACES,
      primary: '#1B5CAE',
      onPrimary: '#FFFFFF',
      primaryContainer: '#DCEBFF',
      onPrimaryContainer: '#0A2952',
      secondaryContainer: '#E6ECF4',
      onSecondaryContainer: '#1D2A3C',
      tertiaryContainer: '#E7F7F0',
      onTertiaryContainer: '#158056',
      errorContainer: '#FDECEB',
      onErrorContainer: '#C83E32',
      ...LIGHT_SEMANTIC,
      meshA: '#1B5CAE',
      meshB: '#3877C9',
    },
  },
  {
    id: 'rose-quartz',
    name: 'Rose Quartz',
    shortName: 'Rose',
    swatchPrimary: '#F8A8C0',
    swatchSecondary: '#381E27',
    dark: {
      ...DARK_MATTE_SURFACES,
      primary: '#F8A8C0',
      onPrimary: '#0B0B0D',
      primaryContainer: '#381E27',
      onPrimaryContainer: '#FFE0EA',
      secondaryContainer: '#1D1D23',
      onSecondaryContainer: '#F0D9E2',
      tertiaryContainer: '#381E27',
      onTertiaryContainer: '#F8A8C0',
      errorContainer: 'rgba(242, 125, 114, 0.14)',
      onErrorContainer: '#F27D72',
      ...DARK_SEMANTIC,
      meshA: '#F8A8C0',
      meshB: '#E28AA5',
    },
    light: {
      ...LIGHT_MATTE_SURFACES,
      primary: '#A8325E',
      onPrimary: '#FFFFFF',
      primaryContainer: '#FADEE7',
      onPrimaryContainer: '#4F0E26',
      secondaryContainer: '#EFE7EA',
      onSecondaryContainer: '#361E28',
      tertiaryContainer: '#E7F7F0',
      onTertiaryContainer: '#158056',
      errorContainer: '#FDECEB',
      onErrorContainer: '#C83E32',
      ...LIGHT_SEMANTIC,
      meshA: '#A8325E',
      meshB: '#C74C79',
    },
  },
  {
    id: 'monochrome-ink',
    name: 'Monochrome Ink',
    shortName: 'Ink',
    swatchPrimary: '#F4F4F6',
    swatchSecondary: '#24242B',
    dark: {
      ...DARK_MATTE_SURFACES,
      primary: '#F4F4F6',
      onPrimary: '#0B0B0D',
      primaryContainer: '#24242B',
      onPrimaryContainer: '#F4F4F6',
      secondaryContainer: '#1D1D23',
      onSecondaryContainer: '#E4E4E9',
      tertiaryContainer: '#24242B',
      onTertiaryContainer: '#F4F4F6',
      errorContainer: 'rgba(242, 125, 114, 0.14)',
      onErrorContainer: '#F27D72',
      ...DARK_SEMANTIC,
      meshA: '#F4F4F6',
      meshB: '#9E9EA8',
    },
    light: {
      ...LIGHT_MATTE_SURFACES,
      primary: '#111114',
      onPrimary: '#FFFFFF',
      primaryContainer: '#E6E5ED',
      onPrimaryContainer: '#111114',
      secondaryContainer: '#ECEBF2',
      onSecondaryContainer: '#1D1D22',
      tertiaryContainer: '#E6E5ED',
      onTertiaryContainer: '#111114',
      errorContainer: '#FDECEB',
      onErrorContainer: '#C83E32',
      ...LIGHT_SEMANTIC,
      meshA: '#111114',
      meshB: '#5B5B66',
    },
  },
];

export const FRIEND_AVATAR_TOKENS: Record<
  string,
  { darkBg: string; darkFg: string; lightBg: string; lightFg: string }
> = {
  sage: { darkBg: '#203023', darkFg: '#B8F296', lightBg: '#E3F3DF', lightFg: '#174A21' },
  lavender: { darkBg: '#2A233D', darkFg: '#C9B8FF', lightBg: '#EAE4FA', lightFg: '#3B2380' },
  tangerine: { darkBg: '#34241D', darkFg: '#FFB48A', lightBg: '#F9E6DC', lightFg: '#6E260A' },
  cobalt: { darkBg: '#1D2B3A', darkFg: '#9CCBFF', lightBg: '#DFEBFA', lightFg: '#143D73' },
  rose: { darkBg: '#362028', darkFg: '#F8A8C0', lightBg: '#F8E3EC', lightFg: '#6D1838' },
  teal: { darkBg: '#1B2E2B', darkFg: '#8FE0CF', lightBg: '#DFF3EE', lightFg: '#104A42' },
  amber: { darkBg: '#322A1B', darkFg: '#F4CD86', lightBg: '#F7EED6', lightFg: '#5E430C' },
  slate: { darkBg: '#26262E', darkFg: '#D8D8E0', lightBg: '#E8E7EE', lightFg: '#282830' },
};

export const FRIEND_COLOR_KEYS = Object.keys(FRIEND_AVATAR_TOKENS);

export function pickNextFriendColorToken(existingCount: number): string {
  return FRIEND_COLOR_KEYS[existingCount % FRIEND_COLOR_KEYS.length];
}

export function getFriendAvatarStyle(
  token: string,
  mode: ThemeMode,
): { background: string; color: string } {
  const entry = FRIEND_AVATAR_TOKENS[token] ?? FRIEND_AVATAR_TOKENS.slate;
  return mode === 'dark'
    ? { background: entry.darkBg, color: entry.darkFg }
    : { background: entry.lightBg, color: entry.lightFg };
}

/**
 * Android 16 / Material 3 Expressive contiguous grouped list card radii (with 3px gap):
 * - Single item: 24px all around
 * - First item: 24px top, 6px bottom
 * - Middle items: 6px all around
 * - Last item: 6px top, 24px bottom
 */
export function getGroupedCardRadiusClass(index: number, total: number): string {
  if (total <= 1) return 'rounded-[24px]';
  if (index === 0) return 'rounded-t-[24px] rounded-b-[6px]';
  if (index === total - 1) return 'rounded-t-[6px] rounded-b-[24px]';
  return 'rounded-[6px]';
}

export function getThemeTokens(themeId: ThemeId, mode: ThemeMode): PaletteTokens {
  const meta = THEME_DEFINITIONS.find((t) => t.id === themeId) ?? THEME_DEFINITIONS[0];
  return mode === 'dark' ? meta.dark : meta.light;
}

declare global {
  interface ExpendNativeBridgeApi {
    setSystemBars?: (surfaceHex: string, isLightMode: boolean) => void;
    haptic?: (kind: 'tick' | 'confirm' | 'click' | 'reject') => void;
    shareText?: (title: string, text: string) => void;
    shareImageWithText?: (title: string, text: string, pngBase64: string) => void;
    exportFile?: (filename: string, mimeType: string, content: string) => void;
    getAppInfo?: () => string;
    requestNotificationPermission?: () => void;
    openInstallPermissionSettings?: () => void;
    checkForUpdates?: (repoSlug: string, notifyUser: boolean) => void;
    downloadAndInstallUpdate?: (apkUrl: string, versionName: string) => void;
    openExternalUrl?: (url: string) => void;
    openMailto?: (mailtoUrl: string) => void;
    openUpiPayment?: (upiUri: string) => void;
    getCloudAuthState?: () => string;
    startFirebaseGoogleSignIn?: (
      clientId: string,
      firebaseApiKey: string,
      firebaseAuthDomain: string,
    ) => void;
    signOutFirebaseGoogle?: () => void;
    syncStateToDrive?: (jsonPayload: string) => void;
    restoreStateFromDrive?: () => void;
  }

  interface Window {
    ExpendNativeBridge?: ExpendNativeBridgeApi;
    TabNativeBridge?: ExpendNativeBridgeApi;
  }
}

export function applyThemeToDocument(themeId: ThemeId, modePref: ThemePreference): PaletteTokens {
  const mode = resolveThemeMode(modePref);
  const tokens = getThemeTokens(themeId, mode);
  const root = document.documentElement;

  root.dataset.theme = themeId;
  root.classList.toggle('dark', mode === 'dark');
  root.classList.toggle('light', mode === 'light');
  root.style.colorScheme = mode;

  root.style.setProperty('--md-surface', tokens.surface);
  root.style.setProperty('--md-surface-dim', tokens.surfaceDim);
  root.style.setProperty('--md-surface-container-low', tokens.surfaceContainerLow);
  root.style.setProperty('--md-surface-container', tokens.surfaceContainer);
  root.style.setProperty('--md-surface-container-high', tokens.surfaceContainerHigh);
  root.style.setProperty('--md-surface-container-highest', tokens.surfaceContainerHighest);
  root.style.setProperty('--md-on-surface', tokens.onSurface);
  root.style.setProperty('--md-on-surface-variant', tokens.onSurfaceVariant);
  root.style.setProperty('--md-primary', tokens.primary);
  root.style.setProperty('--md-on-primary', tokens.onPrimary);
  root.style.setProperty('--md-primary-container', tokens.primaryContainer);
  root.style.setProperty('--md-on-primary-container', tokens.onPrimaryContainer);
  root.style.setProperty('--md-secondary-container', tokens.secondaryContainer);
  root.style.setProperty('--md-on-secondary-container', tokens.onSecondaryContainer);
  root.style.setProperty('--md-tertiary-container', tokens.tertiaryContainer);
  root.style.setProperty('--md-on-tertiary-container', tokens.onTertiaryContainer);
  root.style.setProperty('--md-error-container', tokens.errorContainer);
  root.style.setProperty('--md-on-error-container', tokens.onErrorContainer);
  root.style.setProperty('--md-owe-fg', tokens.oweFg);
  root.style.setProperty('--md-owe-bg', tokens.oweBg);
  root.style.setProperty('--md-collect-fg', tokens.collectFg);
  root.style.setProperty('--md-collect-bg', tokens.collectBg);
  root.style.setProperty('--md-mesh-a', tokens.meshA);
  root.style.setProperty('--md-mesh-b', tokens.meshB);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', tokens.surface);
  }

  try {
    const bridge = window.ExpendNativeBridge ?? window.TabNativeBridge;
    bridge?.setSystemBars?.(tokens.surface, mode === 'light');
  } catch {
    // Browser mode fallback
  }

  return tokens;
}
