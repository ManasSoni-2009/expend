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
  version: '2.3.0',
  versionCode: 18,
  githubRepo: 'ManasSoni-2009/expend',
  supportEmail: 'manassoni009@gmail.com',
} as const;

export const CURRENT_RELEASE_NOTES_MD = `### What's new in Expend v2.3.0
- **Fixed Month & Year Picker (\`TopBar\`):** Fixed the invisible backdrop layer that blocked every tap inside the month switcher. Rebuilt the picker as a root-portaled **Year stepper + 3×4 Month grid** with expense-activity dots, quick **Prev / Today / Next** controls, viewport clamping, and instant Back/Escape dismissal.
- **Overhauled Ledger Filter Sheet:** Fixed the CSS stacking-context trap that hid **Filter ledger** behind the floating navbar. Added a pinned **Show N results** safe-area footer, explicit **Scope** (*Selected month* vs *All history*) without silent overrides, **Category** chips, **Date range** presets with inverted-range **Swap**, **By your share** sort hint, and consistent settlement filtering.
- **Reactive Ledger Graph (\`7D\` / \`Month\`):** The Spending Rhythm chart now dynamically tracks your selected month, custom date range (with weekly bucketing for >62-day spans), cross-month trailing \`7D\` window in the current month, and active attribute filters (*Category*, *Type*, *Friend*, *Group*, *Search*), clearing stale day selection automatically.
- **Fluid Layered Window Flow:** Portaled all modal sheets into \`document.body\`, added \`aria-hidden\` and pointer isolation to covered parent layers, stabilized hardware Back/Escape handling, prevented shell-shrink flicker on lightweight popovers, and tightened scrim/sheet spring timings.
- **Hybrid Lucent Redesign:** Kept the frosted acrylic translucent floating navbar and scrolled header while bringing \`Lucent\` closer to industrial precision: OLED \`#000000\`/\`#111111\`/\`#1A1A1A\` & paper \`#F5F5F5\`/\`#FFFFFF\`/\`#F0F0F0\` surfaces, \`1px\` structural borders, 3-layer typography (\`Doto Variable\` \`'ROND' 100\` hero digits, \`Space Grotesk\` UI, \`Space Mono\` ALL CAPS metadata), discrete segmented block progress bar, square-ended instrument chart bars, and surgical \`#D71921\` micro-signals.

### Highlights from Expend v2.2.3
- **Redesigned Lucent (\`Lucent\`):** Rebuilt around true translucent frosted acrylic depth — real translucent Lucent navbar and scrolled header (no opaque bottom scrim), smoked/chalk acrylic hero widget and rows with subtle etched hairlines, lighter crisp circular \`Doto\` LED dots (\`'wght' 600, 'ROND' 100\`), uppercase \`Space Mono\` metadata, sharp inverted monochrome controls, and restrained \`#D71921\` micro-signals.
- **Butter-Smooth Zero-Jitter Launch Reveal:** Moved cold-launch reveal entirely to GPU CSS compositor \`@keyframes\` (\`transform\` + \`opacity\` only, zero blur overlays, zero root-shell scaling jitter during launch).
- **Restored Spring Page Transitions & Subtle Layer Blur:** Restored the snappy interruptible spring cross-slide transitions (\`mode="popLayout"\`) across tabs and rows, and brought back a refined, subtler \`blur(3px)\` depth scrim on the topmost modal window (\`MotionSheet\`).
- **iOS 27 Glass (\`Liquid\`) Preserved:** Left completely untouched with its real optical SVG refraction navbar, flat Apple HIG cards, and circular action button.

### Highlights from Expend v2.2.2
- **True Translucent Optical Liquid Glass Navbar (\`Liquid\`):** Removed the opaque bottom fade wall sitting behind the floating dock so scrolling cards, icons, and colors visibly flow, blur, and refract right underneath through a real SVG optical displacement lens (\`feDisplacementMap\` + dual specular rim + \`blur(18px) saturate(210%)\`), with translucent scrolled headers and polished HIG spacing.
- **Refined Lucent (\`Lucent\`):** Upgraded \`Doto\` to the variable font with circular LED dots (\`'ROND' 100\`), paired with crisp uppercase technical micro-labels and surgical \`#D71921\` micro-accents (live dot beside **This month**, spend-bar endpoint pip, and subtle active-tab indicator dot) — still zero dot wallpaper, zero wireframe border spam, and monochrome inverted controls.
- **Integrated 120fps Launch Reveal:** Replaced the low-resolution WebGL2 curtain with an infinite-resolution crisp SVG emblem reveal inside a real frosted glass squircle (\`~0.68s\`) that settles the live Pulse screen smoothly underneath (\`scale 0.968 → 1.0\`) with pure \`#000000\` cold-launch matching.
- **Butter-Smooth App-Wide Motion:** Eliminated full-screen \`blur(6px)\` scrim blur in \`MotionSheet\`, stopped animating \`borderRadius\` on the whole app shell, removed nested \`popLayout\` layout thrashing across tabs/rows, and tuned spring physics for locked 120Hz fluidity.

### Highlights from Expend v2.2.1
- **Refined iOS 27 Glass (\`Liquid\`):** Removed every decorative gradient across hero cards, buttons, segmented controls, and tabs — rebuilt with pure flat Apple HIG semantic surfaces (\`#000000\`/\`#1C1C1E\` dark, \`#F2F2F7\`/\`#FFFFFF\` light), flat system blue (\`#0A84FF\`/\`#007AFF\`), concentric neutral optical glass strictly on floating chrome, and a circular \`+\` button.
- **Refined Lucent (\`Lucent\`):** Radical minimalist overhaul — removed dot-grid wallpaper, wireframe border spam, and red floods. Uses pure luminance stepping (\`#000000\`/\`#1B1B1B\` dark, \`#F4F4F4\`/\`#FFFFFF\` light), monochrome inverted active states, restrained single-point \`#D71921\` micro-signals, clean \`Space Grotesk\` UI headers, crisp \`Space Mono\` inline numerals, and dot-matrix \`Doto\` reserved exclusively for the hero monthly spend digits.
- **Fluid App-Open Reveal:** Rebuilt \`GlassRevealSplash\` on a single unified timeline (\`~1.18s\`) with module-level \`256px\` SDF pre-warming, exact \`timeToReach()\` spring sync, frame-1 compile-spike protection, and seamless direct dissolve straight into Pulse (zero start stutter or two-stage exit hitch).

### Highlights from Expend v2.2.0
- **Refreshed Theme Collection:** Added **iOS 27 Glass** (refractive floating chrome, specular rims, HIG grouped inset cards, fluid springs) and **Lucent** (dot-matrix display typography, pure high-contrast surfaces, crisp hairline grid), with seamless migration from previous presets.
- **True Multi-Level Window Stacking:** Rebuilt modal sheets on a dynamic LIFO stack (\`SheetStackProvider\`) so nested windows (\`Settings → Trash\`, \`Group → Expense → Edit\`, \`Friend → Edit\`) always appear on top with depth-aware scale-back and exact Back/Escape dismissal.
- **Fast Liquid Glass Launch Reveal:** Added a snappy (\`~1.35s\`) WebGL2 optical dispersion reveal around the Expend emblem on cold launch (theme-aware, tap-to-skip, reduced-motion safe, CSS fallback).
- **Smoother Scrolling & Motion:** Tuned spring physics, isolated GPU layers, \`content-visibility: auto\` rows, and \`touch-action: pan-y\` across Pulse, People, and Ledger.

### Highlights from Expend v2.1.1
- **Fixed Live Group Invite Joins:** Fixed cold-start Android deep-link drop before React mount, preserved pending invites across Google Sign-In redirects on Web & Android, paused onboarding while an invite sheet is open, automatically switched **People → Groups** after joining (including trashed-group rejoin), and flushed joined groups immediately to device storage.
- **Clear Sign-In Prompt & Inline Errors:** Joining a shared group when signed out now displays a clear **Sign in required** card and brings you straight back to the invite sheet. Failed joins stay open with an actionable inline error message instead of silently closing.
- **Invite Link Hardening (\`j.html\`):** Fixed double URL decoding on group names containing \`%\`, accepted both \`?c=\` and \`?join=\`, and added sign-in guidance.

### Highlights from Expend v2.0
- **1-Tap UPI & Read-Only Web Receipt Links:** Add optional UPI IDs to embed scannable QR codes on Receipt PNGs, pay directly via Android UPI apps with a safe return-to-settle confirmation, and share zero-server \`r.html#...\` web breakdown links.
- **Multi-Payer, 5 Split Modes & 100+ Currencies:** Log bills paid by multiple people, split by **Equal, Exact, %, Shares, or +/- Adjustments**, and record foreign travel receipts with locked live FX rates (0/2/3-decimal aware).
- **Groups / Trips & Cross-Group Rollups:** Organize shared spaces under **People → Groups** with per-group Simplify toggles, archive trips, and view automatic global rollups per friend.
- **All-Time Search, Filters, Trash & Desktop Web:** Search across your entire history with multi-facet filters, restore deleted entries within 30 days, switch **Dark / Light / Auto**, and review ledgers in a responsive 2-pane desktop layout.
- **Opt-In Free Live Shared Circles:** Promote any group to free Firebase Firestore sync with comments, mismatch flags, immutable edit history, and a conditional live Activity bell—still zero ads, limits, or paywalls.`;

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
