# Changelog

All notable releases for **expend** are documented here.

## [v2.3.0] — 2027-01-02

### Month/Year Picker Fix, FilterSheet Overhaul, Reactive Ledger Graph, Layered Flow & Hybrid Lucent Polish
- **Fixed `TopBar` Month/Year Picker (`TopBar.tsx`):** Fixed the `z-30 < z-[34]` backdrop trap that prevented changing months or years. Portaled anchored popover (`z-[55]`) + backdrop (`z-[54]`) into `document.body`, registered with `useSheetStack({ scaleShell: false })` for Back/Escape dismissal, and rebuilt it as a **Year stepper (`‹ 2027 ›`) + 3×4 Month Grid** with expense dots (`#D71921` on Lucent) and quick **Prev / Today / Next** controls.
- **Overhauled `FilterSheet` (`FilterSheet.tsx`, `InsightsView.tsx`):** Portaled sheets via `MotionSheet` so `FilterSheet` always sits cleanly above `FloatingDock` with a pinned safe-area **Show N results** footer. Eliminated the silent `Month → All history` scope hijack, added **Scope**, **Category**, **Date range** presets (`This month`, `Last 7d`, `Last 30d`, `This year`), inline clear buttons, inverted-range **Swap** warning, and **By your share** sort hint.
- **Reactive Ledger Rhythm Chart (`ledger.ts`, `InsightsView.tsx`):** Extracted pure integer-paise `buildRhythmSeries()` supporting cross-month `7D` trailing window in current month, latest-spend `7D` in past/future months, leap-year-aware `Month`, inclusive custom `dateFrom..dateTo` ranges (auto-swapped if inverted, weekly-bucketed above 62 days), and full attribute filter parity. Resets stale selected day on month/range/window changes.
- **Tuned Layered Window Transitions (`SheetStackProvider.tsx`, `MotionSheet.tsx`, `useBackHandler.ts`, `motion.ts`, `App.tsx`):** Split `SheetStackStateContext` (`useSheetStackState`), derived `anySheetOpen` from `modalStackCount`, added `aria-hidden` + `pointerEvents` isolation to backgrounded sheets, guarded focus restore with `isConnected`, ref-stabilized `useBackHandler`, disabled scrim blur under `nothing-lucent`, and tightened `SPRING_SHEET` & `SCRIM_TRANSITION`.
- **Hybrid `nothing-lucent` Redesign (`tokens.ts`, `index.css`):** Preserved the frosted acrylic translucent floating navbar and scrolled header while adopting `#000000`/`#111111`/`#1A1A1A` dark & `#F5F5F5`/`#FFFFFF`/`#F0F0F0` light surfaces, `1px` `#222222`/`#E8E8E8` dividers & `#333333`/`#CCCCCC` intentional borders, `Space Mono` ALL CAPS `0.08em` metadata, discrete **segmented block progress bar** with `#D71921` needle pip, square-ended flat chart bars, and crisp industrial month-picker grid styling. `ios-liquid` and other themes remain untouched.
- Bumped release version to `v2.3.0` (`versionCode = 18`).

## [v2.2.3] — 2026-12-30

### Nothing OS 5 Lucent Redesign, Compositor Launch Reveal, Spring Transitions & Subtle Layer Blur
- **Complete `nothing-lucent` (`Lucent`) Redesign (`tokens.ts`, `index.css`, `TopBar.tsx`):** Added true translucent frosted acrylic Lucent glass to the floating navbar (hiding `.dock-bottom-scrim` so scrolling rows diffuse underneath), translucent scrolled header, smoked/chalk acrylic hero widget (`28px` squircle + etched hairline + inner catch-light), crisp semi-translucent list cards (`24px`), lighter round LED `Doto Variable` hero digits (`'wght' 600, 'ROND' 100`), uppercase `Space Mono` technical micro-labels, sharp monochrome inverted controls, and surgical `#D71921` micro-signals.
- **Zero-Jitter Compositor Launch Reveal (`GlassRevealSplash.tsx`, `index.css`):** Replaced Framer/blur/root-scaling launch animations with pure GPU CSS `@keyframes` (`transform` + `opacity` only on a solid theme-matched stage, zero `backdrop-filter` or `pathLength` recalculation) running smoothly on the RenderThread (`~0.62s`).
- **Restored `v2.2.1` Spring Page Transitions (`motion.ts`, `App.tsx`, `HomeView.tsx`, `PeopleView.tsx`):** Restored interruptible spring `TAB_GLIDE_TRANSITION` (`stiffness: 460, damping: 38, mass: 0.78`) and `mode="popLayout"` across tabs and inner row lists, plus smooth sheet scale-back (`0.955`, `borderRadius: 28`).
- **Improved Subtle Layered-Window Blur (`MotionSheet.tsx`):** Restored softer `blur(3px)` with a lighter `rgba(0, 0, 0, 0.36)` scrim on `depthFromTop === 0` only (zero double-blur on stacked child windows).
- **iOS 27 Glass (`Liquid`) Untouched:** Zero changes to `ios-liquid` optical SVG refraction, flat Apple HIG cards, or circular `+` button.
- Bumped release version to `v2.2.3` (`versionCode = 17`).

## [v2.2.2] — 2026-12-30

### Optical Liquid Glass Navbar, Round-Dot Doto & Red Micro-Accents, Integrated Launch Reveal & 120Hz Motion
- **True Translucent Optical Liquid Glass Navbar (`FloatingDock.tsx`, `index.css`, `TopBar.tsx`):** Removed the `44%` solid bottom fade wall behind the floating dock in `ios-liquid` so scrolling content visibly glides behind the glass capsule. Added a real lightweight inline SVG `feDisplacementMap` optical refraction lens behind `.glass-navbar-tint` (with clean blur fallback), dual specular rim highlights, and translucent scrolled headers.
- **Lucent Round-Dot LEDs & Surgical Red Micro-Accents (`@fontsource-variable/doto`, `index.css`, `HomeView.tsx`, `FloatingDock.tsx`):** Replaced static square-pixel `Doto` (`ROND=0`) with variable `Doto` configured at `'ROND' 100` circular LED dots for hero spend digits, paired with subtle `#D71921` micro-accents (live dot beside *This month*, `7px` budget-bar endpoint pip, `4px` active-tab dot) and crisp technical micro-labels while keeping zero wallpaper/border bloat.
- **Integrated 120fps Launch Reveal (`GlassRevealSplash.tsx`, `styles.xml`, `App.tsx`):** Replaced the low-res `256px` WebGL2 canvas curtain with an infinite-resolution crisp SVG split-loop reveal inside a theme-native frosted/monochrome tile (`~0.68s`) that zooms the live Pulse screen smoothly in underneath (`0.968 → 1.0`), matched to `#000000` Android `windowBackground`.
- **Whole-App 120fps Animation Optimization (`MotionSheet.tsx`, `App.tsx`, `motion.ts`, `HomeView.tsx`, `PeopleView.tsx`):** Removed full-viewport `blur(6px)` from modal scrims, stopped animating `borderRadius` on the root app shell, replaced nested `mode="popLayout"` layout thrashing with crisp GPU-only transforms/opacity, and tuned spring damping/stiffness.
- Bumped release version to `v2.2.2` (`versionCode = 16`).

## [v2.2.1] — 2026-12-30

### Authentic Liquid & Lucent Themes + Fluid Single-Timeline Launch Reveal
- **Authentic `ios-liquid` (Apple HIG):** Removed every decorative gradient on hero cards, primary buttons, dock capsule, active pill, and segmented controls. Switched to pure flat semantic surfaces (`#000000`/`#1C1C1E` dark, `#F2F2F7`/`#FFFFFF` light), flat system blue (`#0A84FF`/`#007AFF`), colorless neutral optical glass strictly on floating chrome, `UISegmentedControl` thumbs, and a circular `+` action button.
- **Radical Minimalism `nothing-lucent` (`Lucent`):** Stripped dot-grid wallpapers, nested wireframe borders, and red button/progress floods. Switched to pure luminance stepping (`#000000` → `#1B1B1B` / `#F4F4F4` → `#FFFFFF`), monochrome inverted active states (`#FFFFFF`/`#000000`), `#D71921` strictly reserved for urgent/unread micro-signals, generous rounded card/pill radii, circular inverted `+` button, `Space Grotesk` headings/UI, `Space Mono` inline figures, and `Doto` strictly on the hero monthly spend digits.
- **Fluid Launch Reveal (`GlassRevealSplash.tsx`):** Eliminated start stutter and two-stage exit hitch by pre-warming a `256×256` SDF on module load, restoring exact `timeToReach()` spring landing synchronization, initializing `rAF` delta after shader compile, and driving the entire exit opacity/scale dissolve (`0.78s → 1.18s`) inside a single unified `rAF` timeline directly over the live Pulse screen.
- **Dock Geometry (`FloatingDock.tsx`):** Tightened concentric `p-[4px]` capsule spacing and removed jarring square-morph on tap.
- Bumped release version to `v2.2.1` (`versionCode = 15`).

## [v2.2.0] — 2026-12-30

### Liquid & Lucent Themes, LIFO Window Stacking, Smooth Motion & Glass Launch Reveal
- **Refreshed Theme Options (`tokens.ts`, `index.css`, `migrations.ts`, `receiptImage.ts`):** Introduced **iOS 27 Glass** (`ios-liquid` — HIG layer discipline, optical floating capsule glass, specular inner rims, SF Pro / Inter system stack) and **Lucent** (`nothing-lucent` — bundled SIL OFL `Doto` + `Space Grotesk` + `Space Mono`, pure OLED/chalk canvas, `1px` grid rules, single-point `#D71921` accent), with transparent migration from legacy saved presets.
- **Dynamic LIFO Window Stacking (`SheetStackProvider.tsx`, `MotionSheet.tsx`, `useBackHandler.ts`, `App.tsx`):** Replaced hardcoded `z-50` across all 13 sheets with ordered dynamic stacking (`100 + depth * 10`), fixing nested sheets (`Settings → Trash`, `Group → ExpenseDetail → QuickAdd`, `Friend → Edit`, `Group → Add expense`), adding depth-aware scale-back/dimming, raising toasts above stacked sheets (`z-[400]`), and ensuring hardware Back/Escape pops strictly the topmost window.
- **Fast WebGL2 Liquid Glass App-Open Reveal (`GlassRevealSplash.tsx`):** Added a non-blocking `~1.35s` single-pass WebGL2 refraction & dispersion reveal (`TEX = 512`, Expend emblem, theme-aware, tap-to-skip, deep-link bypass, `prefers-reduced-motion` aware, CSS fallback, full GPU context cleanup).
- **Smoother Scrolling & Transitions (`motion.ts`, `FloatingDock.tsx`, `TopBar.tsx`, `HomeView.tsx`, `PeopleView.tsx`):** Refined spring curves, moved glass blur control cleanly to CSS per theme, added scroll-aware header transitions, `touch-action: pan-y`, and `content-visibility: auto` row virtualization.
- Bumped release version to `v2.2.0` (`versionCode = 14`).

## [v2.1.1] — 2026-12-26

### Live Group Invite Join Fix & Sign-In Prompt
- **Fixed Cold-Start Deep Links (`MainActivity.java`, `App.tsx`):** Buffered incoming `/j.html` invite links in `window.__expendPendingDeepLink` and added `consumePendingDeepLink()` on `ExpendNativeBridge` so cold-launching the Android APK from an invite link never drops the invite before React mounts.
- **Persisted Pending Invites Across Sign-In (`circleSync.ts`, `App.tsx`):** Saved pending invites in `localStorage` (`expend_pending_invite_v1`) so Google Sign-In redirects on Web PWA or Android return straight back to the invite sheet ready to join.
- **Clear Sign-In Required Prompt & Inline Errors (`InviteJoinSheet.tsx`, `circleSync.ts`):** Added a clear **Sign in required** card when signed out, showed the signed-in account pill once authenticated, surfaced actionable inline errors instead of silently closing on failed joins, handled `ALREADY_EXISTS` / `401` / `403` cleanly, and paused onboarding while an invite sheet is active.
- **Fixed Group Not Appearing in People Tab (`App.tsx`, `PeopleView.tsx`):** Switched `PeopleView` directly to the **Groups** sub-tab after joining or creating a group, handled trashed/archived group rejoins without duplicates, flushed persistence immediately after join, and used the fresh UID returned by `joinLiveCircleWithInvite`.
- **Hardened `hosting/j.html`:** Removed double `decodeURIComponent` on group names containing `%`, accepted both `?c=` and `?join=`, and added Google Sign-In guidance.
- Bumped release version to `v2.1.1` (`versionCode = 13`).

## [v2.0.0] — 2026-12-26

### Premium UX Overhaul, UPI 1-Tap Pay, Multi-Payer, 5 Split Modes, Groups, FX & Free Live Sync
- **1-Tap UPI & Zero-Server Receipt Links (`upi.ts`, `shareSnapshot.ts`, `hosting/r.html`, `receiptImage.ts`, `MainActivity.java`):** Added optional NPCI UPI IDs on profile and friends, embedded crisp scannable **UPI QR tiles** directly on INR Editorial Receipt PNGs, added Android `upi://pay` chooser intent with a **safe return-to-settle confirmation toast**, and added zero-server compressed read-only web snapshot links (`r.html#v1...`).
- **Audit Trail & 30-Day Trash Recovery (`auditTrail.ts`, `TrashSheet.tsx`, `migrations.ts`, `storage.ts`):** Introduced schema `v2` lossless migration (preserving `expend_ledger_state_v1` rollback copy), fixed IDB hydration normalization, added human-readable `RevisionEntry[]` edit diffs, and soft-deleted expenses/settlements/groups into a 30-day recoverable Trash drawer.
- **5 Split Modes, Multi-Payer & 100+ ISO Currencies (`splitEngine.ts`, `multiPayer.ts`, `currencies.ts`, `fxService.ts`, `QuickAddSheet.tsx`):** Added **Equal, Exact, %, Shares, and +/- Adjustments** in exact integer minor units (Largest-Remainder Method), canonical multi-payer waterfall matching (`paid_u - share_u`, zero fake cycles), 100+ ISO-4217 currencies (0/2/3-decimal aware) with cached daily live FX + manual rate override, and a quiet progressive-disclosure metadata rail preserving the 4-second default Quick Log.
- **Groups / Trips & Cross-Group Rollup (`groups.ts`, `GroupsList.tsx`, `GroupDrawer.tsx`, `PeopleView.tsx`, `FriendDrawer.tsx`):** Added dedicated Trip/Home/Couple/Event group containers under **People → Groups** (preserving the 3-tab `FloatingDock`), per-group `Simplify debts` toggle, live settle currency viewer, group CSV export, archive lifecycle, and automatic cross-group balance rollup per friend.
- **All-Time Search, Multi-Facet Filters, `Auto` Theme & Responsive Desktop Web (`InsightsView.tsx`, `FilterSheet.tsx`, `App.tsx`, `sw.js`):** Added `Month | All` search, multi-facet filter sheet, `Dark | Light | Auto` system theme mode, `content-visibility: auto` scrolling, optional local-only compressed bill photo attachment (no OCR, zero Cloud Storage), offline service worker, and a responsive `≥900px` 2-pane desktop rail with keyboard shortcuts (`N`, `/`, `[`/`]`, `1–3`).
- **Opt-In Free Live Shared Circles (`circleSync.ts`, `ExpenseDetailSheet.tsx`, `ActivitySheet.tsx`, `hosting/j.html`, `firestore.rules`, `firestore.indexes.json`):** Added zero-dependency Firestore REST sync for `expend-ef2a8` (**Spark free tier, `$0/mo`**, no Cloud Functions or Cloud Storage) with atomic batch commits, immutable `history`, comments + mismatch flagging, offline outbox queue, conditional live Activity bell, and hardened Firestore Security Rules.
- **Locked Math Engine Expanded (`12 → 17` Invariants):** Added multi-payer conservation, `splitSpec` exactness, FX snapshot consistency, soft-delete isolation, and O(G+F) group rollup parity checks inside `src/engine/mathInvariants.ts`.
- **Hardened Security, Bug Fixes & Smooth Typing (`firestore.rules`, `MainActivity.java`, `QuickAddSheet.tsx`, `useViewportKeyboard.ts`, `useCloudSync.ts`, `ErrorBoundary.tsx`):** Hardened Spark Firestore rules (`5/5` audit: owner-only `/private/invite`, immutable `/members/{uid}` slot locks, server-side invite join proof, strict UPI regex & spot-checks), fixed canonical multiplayer perspective syncing & offline outbox flushing (`settlement` + `dispute_resolve`), eliminated Quick Log typing wipes & 60 Hz IME jitter (`size={1}` mirror grid, guarded window insets, single rAF scroll), stopped the 2.4 s Drive auto-sync loop & decoupled Drive 401 from Firebase Auth, added `ErrorBoundary`, CSP/security headers on Hosting/receipts/invites, CSV formula neutralization, and prototype-pollution guards.
- **New 5-Slide Onboarding, Animated v2.0 Tour & `v1.1.9` Apology Removal (`OnboardingOverlay.tsx`, `V2UpdateTourOverlay.tsx`):** Removed the `v1.1.9`-exclusive `MathFixApologyDialog`, shipped a 4-scene animated **What’s New in v2.0** tour for existing upgraders, and expanded fresh-user onboarding to 5 interactive slides (playable split lab, swipe-to-settle, groups/FX/UPI, offline-first live sync).
- **Play Store Preview Gallery & Verification:** Refreshed `docs/screenshots/` with 12 store-grade framed preview posters (`1080×1920` portraits + `1920×1080` desktop showcase); verified `tsc -b`, 10/10 Vitest suites (67/67 tests incl. 1,500-step 17-invariant fuzz lock), and 18/18 headless Chromium E2E checks with zero console errors.
- Bumped release version to `v2.0.0` (`versionCode = 12`).

## [v1.1.9] — 2026-12-22

### Locked Math Engine, Atomic Simplified Settlements & Transparent Post-Settlement Breakdowns
- **Atomic Simplified Relay Settlements (`ledger.ts`, `useTabStore.ts`, `CircleSimplifySheet.tsx`):** Added `buildSimplifiedTransferSettlements` so settling a simplified group transfer in **Group plan** atomically rewrites the connected component under one shared `offsetGroupId` before marking the transfer paid—eliminating 1-on-1 ledger overshoots when a relay transfer differs from a direct balance. Direct edge settlements clamp strictly to `rawEdges`.
- **Transparent Post-Settlement Math (`FriendDrawer`, `receiptImage.ts`, `ledger.ts`, `QuickAddSheet`):** Added `priorBeforeLastSettlement`, `lastSettlementDelta`, and `lastSettlementNote` metadata so `FriendDrawer`, WhatsApp notes, and Receipt PNGs clearly distinguish **Left after partial settlement**, **After group simplify**, and **Prior balance carried** (with exact `+X before −Y settled` cause), print explicit **`Total +X vs −Y`** equations and **`X of Y offset`** bar labels, replace misleading `Earlier (settled)` dividers with **`Earlier (₹X carried)`** when unpaid balance carries forward, and show a subtle inline backdate warning inside **Log expense** when logging on/before a friend's latest settlement.
- **Strict Post-Settlement Cycles & Exact Integer-Paise Lock (`currency.ts`, `ledger.ts`, `storage.ts`, `InsightsView.tsx`, `SwipeToSettleRow.tsx`):** Unified `toPaise` inclusion checks across `getFriendLedgers` and `computeCircleSimplification`, switched `InsightsView` sorting to `compareEventsNewestFirst`, added drag double-fire guard in `SwipeToSettleRow`, normalized imported JSON numbers/arrays cleanly in `storage.ts`, tightened custom splits to exact paise with **Auto-balance**, fixed `smartParser` ISO dates & `"Rahul owes 250"`, and fixed Largest-Remainder category percentages summing strictly to `100%`.
- **Math Engine Lock (`src/engine/mathInvariants.ts`, `tests/mathLock.test.ts`, `docs/MATH_ENGINE_LOCK.md`):** Formalized all 12 accounting invariants in integer paise and locked them behind exact `Shreyansh`/`Ayush` regressions, atomic relay settlement tests, import sanitization tests, and a **600-step seeded multi-party fuzz test**.
- **One-Time v1.1.9 Apology Notice (`MathFixApologyDialog.tsx`):** Added a version-scoped, one-time apology dialog shown strictly once on `v1.1.9` to users who already have saved expenses or settlements (`expend_apology_seen_v1_1_9`).
- Bumped release version to `v1.1.9` (`versionCode = 11`).

## [v1.1.8] — 2026-12-21

### About Overhaul, Optional Rating & Feedback, Editorial Receipts v2 & Play Quality
- **Preferences → About Overhaul (`SettingsSheet`, `ChangelogBlocks`, `changelog.ts`):** Renamed `App` to `About`, added a structured collapsible **What’s changed** viewer (shared with `UpdateSheet`, parsing section headings, bold lead-in highlights, and inline code chips with offline fallback notes), added **Star repo** and pre-filled **Issues & ideas** GitHub buttons, and added an inline **Privacy & data safety** disclosure.
- **Optional Rating & Feedback (`FeedbackSheet`, `feedback.ts`):** Added a calm, zero-bloat 1–5 star rating sheet with sentiment labels, context-aware topic chips, optional note textarea, explicit opt-in app/device info switch, local persistence (`expend_feedback_v1`), and user-initiated GitHub Issue / Email (`mailto:`) / Copy actions (plus a single dismissible inline note on Pulse after 10+ expenses & 3+ days).
- **Preferences & UpdateSheet Micro-Interaction Polish (`AccordionSection`):** Replaced snapping accordions with smooth CSS grid-row transitions, fixed the budget-edit accordion collapse bug, upgraded currency selection to a gliding `SegmentedPill`, added animated theme swatch halos/luminance-aware checkmarks, clear/Enter/`Saved` feedback on monthly cap, auto-disarming destructive confirmation, Cloud backup crossfades, and GPU `x`-transform `role="switch"` toggles in `UpdateSheet`.
- **Editorial Minimal v2 Sharable Receipts (`receiptImage.ts`):** Redesigned **Friend Breakdown** and **Group Settle-Up** PNG receipts with a single elevated matte card, dashed receipt perforation rules, monogram avatars, `ensureReceiptFonts()` readiness, complete partial-settlement & offset reconciliation math, and neutral vs. semantic transfer colors.
- **Play Store Best-App Guidelines Compliance:** Wrapped root app in `<MotionConfig reducedMotion="user">`, removed viewport `maximum-scale=1.0, user-scalable=no` and enabled pinch-zoom without ugly chrome in `MainActivity`, excluded `expend_auth_prefs.xml` from Android Auto Backup (`data_extraction_rules.xml` & `backup_rules.xml`), added `MotionSheet` focus restoration, added `openMailto` native handler, enlarged key touch targets, and published `docs/PRIVACY_POLICY.md`.
- Bumped release version to `v1.1.8` (`versionCode = 10`).

## [v1.1.7] — 2026-12-17

### Liquid Navbar Highlight, Interruptible Motion & Monochrome Ink Default
- **Eased Liquid Navbar Highlight Pill (`FloatingDock`):** Replaced the single linear progress box with dual-spring leading/trailing droplet kinematics (`SPRING_LIQUID_LEAD` + `SPRING_LIQUID_TRAIL`) that smoothly elongate horizontally (`lag <= 0.48x` slot width), pinch vertically (`scaleY`), morph corner radii dynamically on travel/drag, and expand tactilely on press (`SPRING_PRESS`).
- **App-Wide Interruptible Physics (`motion.ts`, `App.tsx`, `SegmentedPill`, `MotionSheet`, `OnboardingOverlay`, `HomeView`, `SwipeToSettleRow`):** Replaced fixed-duration tweens (`TAB_GLIDE_TRANSITION`, `SCRIM_TRANSITION`, dock press tweens), blocking `AnimatePresence mode="wait"` waits in `OnboardingOverlay`, and non-interruptible keyframe arrays (`[1, 1.16, 1]`, `[0.94, 1.04, 1]`) with velocity-conserving springs. Anchored `MotionSheet` re-grabs cleanly to live `dragY.get()` mid-bounce and cleaned up `SwipeToSettleRow` timers on unmount.
- **Monochrome Ink Default & Visual Polish:** Switched fresh app defaults (`defaults.ts`, `:root` CSS variables before hydration, receipt image fallbacks) to **Monochrome Ink** (`monochrome-ink`), improved `.dock-active-pill` specular contrast on Dark/Light Ink, added hairline rings to theme swatches so Ink’s chalk half stays crisp in Light mode, and made `TopBar`’s theme status dot contrast-aware (`--md-primary`).
- Bumped release version to `v1.1.7` (`versionCode = 9`).

## [v1.1.6] — 2026-12-15

### Minimal Theme-Matched Receipt Cards
- Redesigned shared friend breakdown (`renderFriendReceiptPngBase64`) and group settle-up (`renderCircleReceiptPngBase64`) PNG receipt cards to mirror the active Material 3 Expressive theme (`themeId` + Dark/Light mode), matte container hierarchy, optically coupled currency symbols, top hero balance summary, concise 1-line offset summary, and razor-thin hairline dividers.
- Updated `docs/screenshots/receipt-breakdown.png` and `docs/screenshots/receipt-group.png` with refreshed theme-matched renders, and bumped release version to `v1.1.6` (`versionCode = 8`).

## [v1.1.5] — 2026-12-15

### Android WebView Share Receiver Fix & Smart Startup / Manual Updater
- **Fixed always-failing Share (`"Unable to open share sheet for receipt"`):** Fixed detached `@JavascriptInterface` invocations in `receiptImage.ts` (`window.ExpendNativeBridge.shareImageWithText(...)`) and `SettingsSheet.tsx` (`exportFile`) that threw `TypeError: Illegal invocation` in Chromium Android WebView (`GinJavaBridge`), plus synchronous Base64 `File` encoding for Chrome PWA `navigator.share({ files })` user-activation preservation.
- **Smart `"Check for updates"` confirmation:** Fixed native `up_to_date` event routing inside `useAppUpdater` when `payload.release` is attached, raised toast overlays from `z-[45]` to `z-[70]` above `MotionSheet` (`z-50`), and added an inline `Up to date · v1.1.5` confirmation pill and offline retry cue inside `UpdateSheet`.
- **Reliable Startup Update Popup:** Replaced the `6-hour` cold-start suppression with per-session startup detection (~`650ms` after launch, guarded against background offline error pollution), isolated the update popup into its own `<AnimatePresence>` layer without toast/onboarding collisions, and bumped to `v1.1.5` (`versionCode = 7`).

## [v1.1.4] — 2026-12-15

### Visual Receipt Share Fix & Post-Update Cache Reset
- Fixed `Share receipt image` inside `FriendDrawer` and `CircleSimplifySheet` so tapping Share always renders and attaches the generated breakdown PNG receipt via Android Sharesheet instead of falling back to Copy or displaying an ambiguous icon beside Copy.
- Hardened `MainActivity.shareImageWithText` + `ExpendShareProvider` (`ClipData.newUri` ContentResolver MIME type propagation, `openAssetFile`, and `mime_type` query support) for Android 14/15 Sharesheet image previews.
- Fixed stale **"Update available"** badge/banner persisting after upgrading the APK (`useAppUpdater`, `updater.ts`, `UpdateSheet`, and native `MainActivity` notification tray cleanup on new `versionCode` launch).
- Upgraded `AndroidManifest.xml` to `singleTask` launch mode and added focus-resume native session sync in `useCloudSync` for smoother return from Firebase Google Sign-In (`expend-ef2a8.firebaseapp.com/mobile-auth.html`).
- Bumped release version to `v1.1.4` (`versionCode = 6`).

## [v1.1.3] — 2026-12-15

### Share Button Responsiveness & Android Receipt Share Fix
- Fixed unresponsive **Share** (`Share breakdown receipt`), **Settle**, **Partial**, and **Copy** taps inside `FriendDrawer` where the parent sheet's touch-drag listener intercepted finger taps before button clicks could fire.
- Hardened `shareReceiptWithImage` (`receiptImage.ts`) with safe Canvas PNG error guards and automatic fallback to native `ExpendNativeBridge.shareText` if image rendering fails.
- Improved Android `MainActivity.shareImageWithText` + `ExpendShareProvider` (`getStreamTypes("image/png")`, fresh timestamped receipt files under `cache/share/`, chooser URI read grant flags, and UI-thread exception fallback to plain-text share).
- Bumped release version to `v1.1.3` (`versionCode = 5`).

## [v1.1.2] — 2026-12-15

### Reliable Android Google Sign-In via Firebase Hosting OAuth Bridge
- Fixed `Error 400: invalid_request ("Custom URI scheme is not enabled for your Android client")` without requiring legacy manual console flags by routing Android OAuth cleanly through **expend**'s Firebase Hosting auth handler (`https://expend-ef2a8.firebaseapp.com/mobile-auth.html` -> `/__/auth/handler`).
- Added `hosting/.well-known/assetlinks.json`, `hosting/mobile-auth.html`, and dual fragment/query token handoff inside `MainActivity.java`.
- Redesigned `README.md` with curated real mobile screenshots across Dark Obsidian Sage, Light Ceramic Rose, Interactive Onboarding, Quick Log, Circle Simplification, Ledger Analytics, Preferences Cloud Sync, and generated PNG math receipts (`docs/screenshots/`).
- Bumped Android release to `v1.1.2` (`versionCode = 4`).

## [v1.1.1] — 2026-12-15

### Live Firebase Project (`Expend`) & Google Drive `appDataFolder` Sync Connected
- Connected **expend** directly to Firebase project **Expend** (`expend-ef2a8`), registering Android (`com.expend.app` + release keystore SHA-1/SHA-256 certificates) and Web apps, enabling Firebase Authentication Google Sign-In, and enabling Google Drive API (`drive.googleapis.com`).
- Populated `FIREBASE_CONFIG` in `src/config/release.ts`, native credentials in `android/app/src/main/res/values/strings.xml`, and `android/app/google-services.json`.
- Hardened native PKCE -> Firebase Identity Toolkit (`accounts:signInWithIdp`) sign-in with automatic `access_token` fallback in `MainActivity.java`.
- Bumped release version to `v1.1.1` (`versionCode = 3`) for seamless OTA delivery to `v1.1.0` devices.

## [v1.1.0] — 2026-12-15

### Interactive Onboarding & Clean Production Launch
- Added a 4-step interactive onboarding tour (`OnboardingOverlay`) with a playable ₹1,200 friend splitter and live swipe-to-settle sandbox demonstrating zero double-counting, replayable anytime under **Preferences → App → Replay quick tour**.
- Removed demo sample datasets and demo pills from production installs so fresh launches open cleanly at `₹0` (fixtures kept isolated in `tests/`).

### Breakdown PNG Receipts & Clean Share Summaries
- Upgraded friend and group settle-up share actions with structured multi-line WhatsApp/UPI breakdowns and high-DPI generated PNG math receipt images (`receiptImage.ts`).
- Added native Android `ExpendShareProvider` (`ContentProvider` / `image/png` `ACTION_SEND`) in `MainActivity.java` with Web Share API `files` fallback.

### Quick Log Polish & Soft-Keyboard Handling
- Rewrote `SegmentedPill` to glide strictly along its horizontal track axis without diagonal jumps when `QuickAddSheet` resizes across `Solo`, `Friend paid`, and `I paid`.
- Refined `Quick type` toggle spacing and added `useViewportKeyboard` + native `WindowInsets` IME listeners so Amount and inline `+ New` friend inputs scroll cleanly into view above soft keyboards.

### Optional Firebase Auth + Google Drive Cloud Sync (Preferences)
- Added Preferences-only optional Google Sign-In via Firebase Authentication (`accounts:signInWithIdp`) + PKCE (`com.expend.app:/oauth2redirect`) and encrypted hidden Google Drive `appDataFolder` JSON backup & restore (`expend-ledger-backup.json`).
- Bumped Android release metadata to `v1.1.0` (`versionCode = 2`).

## [v1.0.0] — 2026-12-15

### Brand & Android Release Packaging
- Introduced the **expend** brand identity, lowercase typographic mark, and Split-Loop geometric icon (`SVG`, `192×192`, `512×512`, adaptive vector layers, Android 13+ monochrome themed icon, and `mdpi`–`xxxhdpi` launcher PNGs).
- Finalized native Android APK package (`com.expend.app`, SDK 26–35, hardware-accelerated WebView, edge-to-edge WindowInsets, system MediaStore Downloads export to `Downloads/expend/`).

### Auto-Update & GitHub Releases Notifications
- Added native Android (`PackageInstaller` + `NotificationChannel`) and PWA GitHub Releases update checker tracking `releases/latest`.
- Added in-app `App updates` sheet with release changelog viewer, live APK download progress, Android tray notification alerts on new releases, and one-tap OS installer launch.

### Core Ledger & Material 3 Expressive UI
- Deterministic pure-function accounting engine (`Solo`, `Friend paid`, `I paid`, `Settlement`) with zero double-counting and strict month-boundary integrity.
- Multi-party `Friend paid -> Split bill` co-friend tagging, connected-component Minimum-Cash-Flow group debt simplification (`Simplify tabs`), peer-to-peer settlements, and friend-detail peer balance tracking.
- Matte Obsidian & Ceramic Material 3 Expressive design system with 6 dynamic palettes, 120Hz GPU-composited transitions, liquid-drag dock pill, interactive chart scrubbing, and JSON/CSV backup & restore.
