<div align="center">
  <br />
  <img src="public/icons/expend-icon.svg" alt="expend app icon" width="104" height="104" />
  <h1>expend</h1>
  <p><strong>Personal spend &amp; friend tabs, simplified.</strong></p>
  <p>Single-player hangout IOU checklists fused with an honest personal monthly ledger — zero friend logins, zero bloated groups, and zero double-counting when tabs settle.</p>

  <p>
    <a href="https://github.com/ManasSoni-2009/expend/releases/latest">
      <img src="https://img.shields.io/github/v/release/ManasSoni-2009/expend?label=Android%20APK&color=B8F296&labelColor=141418&style=for-the-badge" alt="Latest Android Release" />
    </a>
    <a href="https://github.com/ManasSoni-2009/expend/actions/workflows/ci.yml">
      <img src="https://img.shields.io/github/actions/workflow/status/ManasSoni-2009/expend/ci.yml?style=for-the-badge&label=CI&labelColor=141418&color=6CE4AF" alt="CI Status" />
    </a>
    <img src="https://img.shields.io/badge/Android-8.0%E2%80%9315%20%C2%B7%201.6%20MB-1D1D23?style=for-the-badge&labelColor=141418" alt="Android 8.0 to 15" />
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/license-MIT-C9B8FF?style=for-the-badge&labelColor=141418" alt="MIT License" />
    </a>
  </p>

  <p>
    <a href="https://github.com/ManasSoni-2009/expend/releases/latest"><strong>⬇ Download Latest Android APK</strong></a>
    &nbsp;·&nbsp;
    <a href="CHANGELOG.md"><strong>Release Notes</strong></a>
    &nbsp;·&nbsp;
    <a href="#build-from-source"><strong>Build Locally</strong></a>
  </p>
</div>

---

## What’s New in Expend v2.0

- **1-Tap UPI & Read-Only Web Receipt Links:** Add optional UPI IDs to embed scannable QR codes on receipt PNGs, pay directly via Android UPI apps with safe return-to-settle confirmation, and share zero-server `r.html#...` breakdown links (`https://expend-ef2a8.web.app/r.html`).
- **Multi-Payer, 5 Split Modes & 100+ Currencies:** Log multi-payer bills, split by **Equal, Exact, %, Shares, or +/- Adjustments**, and record foreign travel receipts with locked FX rates (0/2/3-decimal aware).
- **Groups / Trips & Cross-Group Rollups:** Organize shared spaces under **People → Groups** with per-group Simplify toggles, default split ratios, archive states, and automatic global rollups per friend.
- **All-Time Search, Filters, Trash & Desktop Web:** Search across your full ledger history, restore deleted entries within 30 days, switch **Dark / Light / Auto**, and use a responsive desktop layout with keyboard shortcuts (`N`, `/`, `[`, `]`, `1`–`3`).
- **Opt-In Free Live Shared Circles (Firebase Spark `$0/mo`):** Promote any group to live Firestore sync with revocable invite links, comments, mismatch flags, immutable edit history, and a conditional live Activity bell — still zero ads, limits, or paywalls.

---

## Visual Tour · Expend v2.0

Built around **Material 3 Expressive** matte tonal layers, connected card geometry (`24px` outer caps · `6px` seams), liquid-drag navigation, and zero card-soup clutter across Dark Obsidian, Ceramic Light, and a 3-pane Desktop PWA.

<div align="center">
  <table>
    <tr>
      <td align="center" width="25%">
        <img src="docs/screenshots/pulse-dark.png" alt="Pulse home in Dark Electric Sage" width="215" />
        <br /><sub><strong>Pulse · Obsidian Sage</strong><br />Monthly true spend &amp; open tabs</sub>
      </td>
      <td align="center" width="25%">
        <img src="docs/screenshots/pulse-light-rose.png" alt="Pulse home in Light Rose Quartz" width="215" />
        <br /><sub><strong>Ceramic &amp; Obsidian</strong><br />Dark, Light &amp; Auto · 6 palettes</sub>
      </td>
      <td align="center" width="25%">
        <img src="docs/screenshots/quicklog-friend-paid.png" alt="4-second Quick Log with multi-payer and 5 split modes" width="215" />
        <br /><sub><strong>4-Second Quick Log</strong><br />Multi-payer, 5 splits &amp; travel FX</sub>
      </td>
      <td align="center" width="25%">
        <img src="docs/screenshots/people-dark.png" alt="People net balance and open tabs" width="215" />
        <br /><sub><strong>People &amp; Net Balance</strong><br />Auto-netted tabs across months</sub>
      </td>
    </tr>
    <tr>
      <td align="center" width="25%">
        <img src="docs/screenshots/circle-simplify.png" alt="Group debt simplification" width="215" />
        <br /><sub><strong>Group Simplify</strong><br />Minimum-Cash-Flow trip netting</sub>
      </td>
      <td align="center" width="25%">
        <img src="docs/screenshots/group-live-sync.png" alt="Free opt-in live shared groups on Firebase Spark" width="215" />
        <br /><sub><strong>Live Shared Circles</strong><br />Free Firebase sync &amp; invites</sub>
      </td>
      <td align="center" width="25%">
        <img src="docs/screenshots/friend-drawer.png" alt="Friend drawer with UPI QR and audit trail" width="215" />
        <br /><sub><strong>Friend Drawer &amp; UPI</strong><br />1-tap UPI, partial pay &amp; timeline</sub>
      </td>
      <td align="center" width="25%">
        <img src="docs/screenshots/ledger-dark.png" alt="Ledger analytics screen" width="215" />
        <br /><sub><strong>Ledger Analytics</strong><br />Scrubbable charts &amp; full search</sub>
      </td>
    </tr>
    <tr>
      <td align="center" width="33%">
        <img src="docs/screenshots/onboarding-split.png" alt="Interactive 5-slide onboarding split lab" width="225" />
        <br /><sub><strong>Interactive Tour</strong><br />5-slide playable split lab</sub>
      </td>
      <td align="center" width="33%">
        <img src="docs/screenshots/v2-update-tour.png" alt="Expend v2.0 animated update tour" width="225" />
        <br /><sub><strong>v1 → v2.0 Tour</strong><br />Safe migration &amp; 4-scene guide</sub>
      </td>
      <td align="center" width="33%">
        <img src="docs/screenshots/preferences-cloud.png" alt="Preferences and optional cloud backup" width="225" />
        <br /><sub><strong>Local-First &amp; Backup</strong><br />Drive appDataFolder &amp; Trash</sub>
      </td>
    </tr>
  </table>
  <p>
    <img src="docs/screenshots/desktop-3pane.png" alt="Expend v2.0 Desktop 3-pane Web PWA" width="880" />
    <br /><sub><strong>Desktop &amp; Tablet 3-Pane PWA</strong> · Keyboard shortcuts (<code>N</code>, <code>/</code>, <code>[</code>, <code>]</code>, <code>1–3</code>), live standing rail &amp; offline IndexedDB</sub>
  </p>
</div>

---

## Visual Breakdown Receipts

Tapping **Share** on a friend tab or group settle-up plan generates a **crisp high-DPI PNG math receipt card** paired with a clean itemized WhatsApp/UPI summary (`ExpendShareProvider` `ACTION_SEND` on Android, Web Share API on browsers):

<div align="center">
  <table>
    <tr>
      <td align="center" width="50%">
        <img src="docs/screenshots/receipt-breakdown.png" alt="Generated friend breakdown PNG receipt" width="380" />
        <br /><sub><strong>Friend Settlement Receipt</strong> · Every open item &amp; final net balance</sub>
      </td>
      <td align="center" width="50%">
        <img src="docs/screenshots/receipt-group.png" alt="Generated group settle-up PNG receipt" width="380" />
        <br /><sub><strong>Group Settle-Up Plan</strong> · Minimum-transfer instructions at a glance</sub>
      </td>
    </tr>
  </table>
</div>

---

## The Accounting Guarantee (`Zero Double-Counting`)

Standard note checklists break monthly expense tracking; standard expense trackers inflate group bills. **expend** strictly separates **personal consumption** from **IOU cash flow**:

| Entry Mode | Personal Monthly Spend | Out-of-Pocket Cash | Friend Tab Impact |
| --- | --- | --- | --- |
| **Solo** (`₹120` metro) | **`+₹120`** in expense month | `+₹120` | Unchanged |
| **Friend paid** (`Rahul paid ₹560`, my share `₹280`) | **`+₹280` immediately** in expense month | `₹0` today | You owe Rahul **`−₹280`** (+ optional multi-party split) |
| **I paid** (`₹1,200` for 4 friends, or `Exclude me`) | **Only your share (`+₹300` / `+₹0`)** | `+₹1,200` | Friends owe **`+₹300`** each |
| **Settlement** (`You ↔ Rahul`, full / partial / simplified) | **`₹0` change (never double-counted)** | Settled transfer | Net tab reduces toward `₹0` with audit trail |

- **Cross-Month Tab Integrity**: Monthly budgets strictly reflect consumption in that calendar month, while unpaid IOUs roll across months cleanly until settled.
- **Minimum-Cash-Flow Simplification**: Connected-component graph netting (`computeCircleSimplification`) reduces multi-party debt loops (`Simplify N tabs → M payments`) while preserving every person's exact net balance.

---

## Privacy First · Optional Google Drive Sync & OTA Updates

<div align="center">
  <table>
    <tr>
      <td align="center" width="230">
        <img src="docs/screenshots/preferences-cloud.png" alt="Preferences and optional cloud sync" width="205" />
      </td>
      <td valign="middle" align="left">
        <ul>
          <li><strong>Local-First by Default</strong>: Zero login required to use the entire app. Data persists offline via dual <code>localStorage</code> + IndexedDB snapshots with instant JSON/CSV export to <code>Downloads/expend/</code>.</li>
          <li><strong>Optional Cloud Backup (Preferences Only)</strong>: Connected to Firebase Project <code>Expend</code> (<code>expend-ef2a8</code>) with Google Sign-In backing up strictly to Google Drive's private hidden <code>appDataFolder</code>.</li>
          <li><strong>6 Dynamic Material You Palettes</strong>: Switch between <em>Electric Sage</em>, <em>Digital Lavender</em>, <em>Tangerine Bloom</em>, <em>Cobalt Mist</em>, <em>Rose Quartz</em>, and high-contrast <em>Monochrome Ink</em> in Dark or Light mode.</li>
          <li><strong>Built-In GitHub Releases Auto-Updater</strong>: Checks <a href="https://github.com/ManasSoni-2009/expend/releases/latest"><code>releases/latest</code></a> periodically or manually, alerts the Android tray (<code>expend_updates</code>), and installs APK updates seamlessly via Android <code>PackageInstaller</code>.</li>
        </ul>
      </td>
    </tr>
  </table>
</div>

---

## Install on Android

1. Download the latest signed **`expend-v*.apk`** from [**GitHub Releases**](https://github.com/ManasSoni-2009/expend/releases/latest).
2. Open the APK on your device (**Android 8.0–15**) and allow *Install unknown apps* if prompted.
3. Future updates arrive automatically inside **Preferences → App → App updates**.

---

## Build from Source

```text
├── android/                         # Native Android shell (com.expend.app, SDK 26–35)
│   └── app/src/main/
│       ├── AndroidManifest.xml
│       ├── google-services.json
│       ├── java/com/expend/app/     # MainActivity (WebView, OTA, OAuth bridge), ExpendShareProvider
│       └── res/                     # Adaptive/Monochrome XML + mdpi..xxxhdpi launcher PNGs
├── docs/screenshots/                # Verified mobile UI captures & sample receipt PNGs
├── hosting/                         # Firebase Hosting OAuth bridge (mobile-auth.html + assetlinks.json)
├── public/icons/                    # Master Split-Loop SVG mark & PWA icons (192 / 512)
├── scripts/
│   ├── build-apk.sh                 # Builds resources (aapt2), DEX (d8), R+ alignment & v2/v3 signing
│   └── pack_apk.py                  # 4-byte aligned APK zip assembler
├── src/
│   ├── config/release.ts            # App version, GitHub Releases repo & Firebase config
│   ├── design/                      # Material 3 Expressive palettes, springs, haptic hooks
│   ├── engine/                      # Ledger math, smart parser, canvas receipt PNGs, Drive sync, OTA
│   ├── hooks/                       # Store, viewport keyboard tracker, back stack, updater, cloud sync
│   └── components/                  # Pulse, People, Ledger, OnboardingOverlay, QuickAdd, Drawers & Sheets
└── tests/                           # Vitest suite (ledger, circle simplify, parser, sync & updater)
```

```bash
# 1. Install dependencies
npm install

# 2. Typecheck, run tests, and build production bundle
npm test
npm run build

# 3. Package & sign native Android APK (requires Android SDK 35 + JDK 17/21 + Python 3)
bash scripts/build-apk.sh
# Output: dist-apk/expend-release.apk
```
