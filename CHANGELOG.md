# Changelog

All notable releases for **expend** are documented here.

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
