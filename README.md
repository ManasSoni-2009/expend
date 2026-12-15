<div align="center">
  <img src="public/icons/expend-icon.svg" alt="expend app icon" width="96" height="96" />
  <h1>expend</h1>
  <p><strong>Personal spend &amp; friend tabs, simplified.</strong></p>
  <p>
    <a href="https://github.com/ManasSoni-2009/expend/releases/latest">
      <img src="https://img.shields.io/github/v/release/ManasSoni-2009/expend?label=Android%20APK&color=B8F296&style=for-the-badge" alt="Latest Android Release" />
    </a>
    <a href="https://github.com/ManasSoni-2009/expend/actions/workflows/ci.yml">
      <img src="https://img.shields.io/github/actions/workflow/status/ManasSoni-2009/expend/ci.yml?style=for-the-badge&label=CI" alt="CI Status" />
    </a>
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/license-MIT-6CE4AF?style=for-the-badge" alt="MIT License" />
    </a>
  </p>
</div>

---

**expend** combines instant single-player hangout IOU checklists with an accurate personal monthly expense engine—zero friend logins, zero bloated groups, and zero double-counting when tabs settle.

Built with **React 19 + TypeScript + Tailwind CSS + Framer Motion** and packaged as a lightweight (~1.5 MB) native Android WebView APK (`com.expend.app`, Android 8.0–15 / API 26–35) with built-in **GitHub Releases OTA updates & system notifications**.

---

## Core Features

### Deterministic Personal Ledger (Zero Double-Counting)
- **Solo Expense**: Tracks personal spend and cash out-of-pocket directly in the expense's month.
- **Friend Paid**: Logs your share immediately into monthly personal spend while recording what you owe the payer—plus optional **Multi-Party Split (`Split bill`)** to tag other friends in the bill simultaneously.
- **I Paid**: Logs *only your true share* into monthly personal spend (with an optional `Exclude me` toggle), rather than inflating your month by the full group bill.
- **Settlement (`0` spend impact)**: Settling partial, full, peer-to-peer, or simplified offsets updates open tabs cleanly without ever double-counting past expenses.

### Connected-Component Group Simplification
- Computes exact net positions across `'me'` and all friends in each connected debt component (`computeCircleSimplification`).
- Solves **Minimum-Cash-Flow** transfers (`Simplify N tabs -> M payments`) while keeping every person's net balance 100% invariant.
- Supports atomic, Undo-safe in-app tab rewiring (`Simplify in app`), direct `"With other friends"` peer tracking inside friend drawers, and one-tap WhatsApp / UPI share summaries.

### Material 3 Expressive UI, Onboarding & 120Hz Motion
- **Interactive Game-Like Onboarding**: Playable bill-splitting & swipe-to-settle sandbox on first run (replayable in **Preferences**), starting fresh installs at a clean `₹0` slate.
- **Visual Receipt PNG Shares**: One-tap share sends clean itemized breakdowns alongside a rendered high-DPI PNG receipt card via Android `FileProvider` or Web Share API.
- **Matte Tonal Surfaces**: Zero glossy gradients or noisy card clutter; Android 16 Material 3 Expressive contiguous grouped cards (`24px` outer caps / `6px` inner seams / `3px` gaps) and opaque drag-to-dismiss sheets with soft-keyboard viewport awareness.
- **6 Dynamic Palettes (Dark & Light)**: Electric Sage, Digital Lavender, Tangerine Bloom, Cobalt Mist, Rose Quartz, and high-contrast Monochrome Ink.
- **Interactive Analytics & Local/Drive Backup**: Touch-scrubbable 7-day & monthly spend chart (`Ledger`), integrated category bars, inline `"Quick type"` smart parser (`250 to Rahul momos`, `1200 Rahul paid split Aman Dev dinner`), JSON/CSV backup (`Downloads/expend/`), and optional Firebase + Google Drive `appDataFolder` cloud sync in **Preferences**.

### Built-In GitHub Releases Auto-Updater & Tray Alerts
- Periodically checks [`ManasSoni-2009/expend` Releases](https://github.com/ManasSoni-2009/expend/releases/latest) on launch or on-demand from **Preferences → App → `expend`**.
- Displays an in-app glass notification banner and posts an Android tray notification (`expend_updates` channel) when a new release tag drops.
- Streams `.apk` release assets inside the native APK directly into Android `PackageInstaller` with live download progress and system install confirmation.

---

## Tech Stack & Repository Layout

```text
├── android/                   # Native Android shell (com.expend.app, SDK 26–35)
│   └── app/src/main/
│       ├── AndroidManifest.xml
│       ├── java/com/expend/app/MainActivity.java   # WebView bridge, PackageInstaller OTA, Notifications
│       └── res/                                    # Adaptive/Monochrome XML + mdpi..xxxhdpi icons
├── public/icons/              # Master expend SVG mark & PWA PNG icons (192 / 512)
├── scripts/
│   ├── build-apk.sh           # Compiles resources (aapt2), Java -> DEX (d8), aligns & signs APK
│   └── pack_apk.py            # Deterministic 4-byte aligned Android R+ APK zip packer
├── src/
│   ├── config/release.ts      # Brand metadata & GitHub Releases endpoints
│   ├── design/                # Material 3 Expressive tokens, spring physics, haptics
│   ├── engine/                # Pure ledger math, smart parser, IndexedDB/localStorage, OTA updater
│   ├── hooks/                 # Store hook, back handler, GitHub updater hook
│   └── components/            # Pulse, People, Ledger, QuickAddSheet, CircleSimplifySheet, UpdateSheet
└── tests/                     # Vitest suite (ledger math, smart parser, semver updater)
```

---

## Local Development & Android APK Build

```bash
# 1. Install dependencies
npm install

# 2. Run typecheck, unit tests, and production web build
npm test
npm run build

# 3. Package & sign native Android APK (requires Android SDK 35 + Java 17/21 + Python 3)
bash scripts/build-apk.sh
# Output: dist-apk/expend-release.apk
```

---

## Install on Android

Download the latest signed APK from [**Releases**](https://github.com/ManasSoni-2009/expend/releases/latest) (`expend-v1.1.0.apk`), open it on your Android device (Android 8.0+), and grant *Install unknown apps* if prompted. Future releases can be downloaded and updated directly inside **expend**.

To enable optional Google Drive `appDataFolder` cloud backup on custom builds, add your Firebase project web config and Android/Web OAuth client ID in `src/config/release.ts` and `android/app/src/main/res/values/strings.xml`.
