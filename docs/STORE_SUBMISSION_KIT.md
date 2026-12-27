# Expend — App Store Submission Kit (`v2.1.1`)

All ready-to-paste details and asset paths for submitting **Expend (`com.expend.app`)** to alternative Android app stores.

---

## Core Package & Release Metadata
| Field | Value |
| --- | --- |
| **App Name** | `Expend` |
| **Package Name** | `com.expend.app` |
| **Version** | `2.1.1` (`versionCode = 13`) |
| **Category** | Finance / Productivity |
| **License** | `MIT` |
| **Price / Ads / IAP** | Free · No ads · No subscriptions · No trackers |
| **Min / Target SDK** | Android `8.0` (API `26`) – Android `15` (API `35`) |
| **APK Download URL** | `https://github.com/ManasSoni-2009/expend/releases/download/v2.1.1/expend-release.apk` |
| **Latest Releases** | `https://github.com/ManasSoni-2009/expend/releases/latest` |
| **APK Size** | `1.6 MB` (APK Signature Scheme `v2` & `v3`) |
| **APK SHA-256 (`v2.1.1`)** | `01b8cc8192b765b2e425df9fbb7aa2a0fdd16208ec3e3f3e152e3ccd938b127f` |
| **Website / Web PWA** | `https://expend-ef2a8.web.app` |
| **Source Code** | `https://github.com/ManasSoni-2009/expend` |
| **Privacy Policy** | `https://github.com/ManasSoni-2009/expend/blob/main/docs/PRIVACY_POLICY.md` |
| **Support Email** | `manassoni009@gmail.com` |
| **High-Res Icon (`512×512`)** | `public/icons/icon-512.png` (also `fastlane/metadata/android/en-US/images/icon.png`) |
| **Screenshots (`1080×1920`)** | `fastlane/metadata/android/en-US/images/phoneScreenshots/1.png`–`8.png` (all 12 in `docs/screenshots/`) |
| **Fastlane Metadata** | `fastlane/metadata/android/en-US/` |

> **Important for Uptodown & APKPure:** Upload **`public/icons/icon-512.png`** (`512×512`), **NOT** `mipmap-xxxhdpi/ic_launcher.png` (`192×192`), because Uptodown rejects icons under `256×256`.

---

## Copy-Paste Store Listing Copy

**Short description (≤ 80 chars):**
> Personal spend & friend tabs with UPI QR, 5 split modes & free live groups.

**Tags / Keywords:**
`expense tracker, split bills, splitwise alternative, iou tracker, group expenses, upi, personal finance, offline, material 3, open source`

**Full description:**
Use [`fastlane/metadata/android/en-US/full_description.txt`](../fastlane/metadata/android/en-US/full_description.txt).

**Changelog (`v2.1.1`, `versionCode 13`):**
Use [`fastlane/metadata/android/en-US/changelogs/13.txt`](../fastlane/metadata/android/en-US/changelogs/13.txt).

---

## Store-by-Store Status & Submission Steps

### Already Live / In Progress
- **GitHub Releases:** Live (`v2.1.1`) — https://github.com/ManasSoni-2009/expend/releases/tag/v2.1.1
- **Orion Store (`Orion-Data`):** PR open (`#5554`) — https://github.com/RookieEnough/Orion-Data/pull/5554
- **Web PWA:** Live — https://expend-ef2a8.web.app

### Manual Developer-Portal Uploads (Account Login / CAPTCHA Required)
1. **APKPure** — https://developer.apkpure.com/
   - Create/sign in to developer account → **Submit App** → upload `dist-apk/expend-release.apk` (`com.expend.app`).
   - Attach `public/icons/icon-512.png` and screenshots `1.png`–`8.png` from `fastlane/metadata/android/en-US/images/phoneScreenshots/`.
   - Paste description, changelog, privacy policy URL, and website.
2. **Uptodown** — https://developers.uptodown.com/
   - Sign in → **Add new app** → Android → upload `dist-apk/expend-release.apk`.
   - Use **`icon-512.png`** (`512×512`, meets `≥256×256` rule) and all `1080×1920` screenshots.
   - *Review tip:* Explicitly note native Android features in review notes (`ExpendShareProvider` PNG receipt sharing, `upi://pay` chooser intent, Android App Links `/j.html` & `/r.html`, `PackageInstaller` OTA updater, offline IndexedDB) so reviewers do not classify it as a thin WebView wrapper.
3. **OpenAPK** — https://openapk.net/submit
   - Submit **Title:** `Expend`, **Repository URL:** `https://github.com/ManasSoni-2009/expend`, your name, and email (MIT open-source + APK releases match their exact criteria).
4. **Aptoide (Catappult)** — https://developer.aptoide.com/
   - Sign in → upload signed APK + `icon-512.png` + screenshots + copy-paste metadata.
5. **AlternativeTo** — https://alternativeto.net/
   - Submit Expend as a free, open-source alternative to Splitwise / Tricount / Sesterce (strong organic discovery).
6. **Samsung Galaxy Store** (`https://seller.samsungapps.com/`) & **Amazon Appstore** (`https://developer.amazon.com/apps-and-games`)
   - Optional free broader store reach using the same signed APK and assets.

### FOSS Repositories & Direct GitHub Updaters
- **Obtainium (Direct — works immediately):**
  - Users can paste `https://github.com/ManasSoni-2009/expend` straight into Obtainium today.
  - *Curated list (`apps.obtainium.imranr.dev`) note:* PRs currently require `≥ 100` GitHub stars and `≥ 8` months repo age (Expend currently has `2` stars). Re-submit once eligible.
- **IzzyOnDroid** (`https://gitlab.com/IzzyOnDroid/repo` — F-Droid-compatible repo serving upstream GitHub Release APKs):
  - Fastlane metadata is now ready (`fastlane/metadata/android/en-US/`).
  - *Compliance step before filing GitLab inclusion issue:* Either ship an optional `expend-foss.apk` release asset with `REQUEST_INSTALL_PACKAGES` + built-in updater stripped, OR add an explicit opt-in disclosure that the built-in GitHub updater bypasses IzzyOnDroid verification.
- **F-Droid Main Repo** (`https://gitlab.com/fdroid/fdroiddata`):
  - Currently **not eligible as-is** because F-Droid requires reproducible source-only builds (Gradle/free tooling without bundled prebuilt artifacts), forbids built-in self-updaters (`REQUEST_INSTALL_PACKAGES`), and flags proprietary Google/Firebase services (`NonFreeNet` / Drive OAuth). Would require a dedicated `foss` flavor.
- **Zapstore** (`https://zapstore.dev/`):
  - Decentralized Nostr APK store (no gatekeeper review); publish via `zsp` CLI with your own Nostr key linked to your Android signing key.
