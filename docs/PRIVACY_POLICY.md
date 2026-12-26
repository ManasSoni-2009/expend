# Privacy Policy — expend

**Effective date:** December 21, 2026  
**Package:** `com.expend.app`  
**Repository:** https://github.com/ManasSoni-2009/expend  
**Contact:** manassoni009@gmail.com

`expend` is a **local-first, zero-login** personal expense and friend IOU tracker. We do not run advertising networks, analytics trackers, telemetry SDKs, or proprietary user data servers.

## 1. Data Stored Locally on Your Device
All expenses, friend tags (name + avatar color), settlements, preferences, and optional app rating/feedback notes are stored strictly on your device using browser/WebView `localStorage` and `IndexedDB`. Friend profiles never require accounts, phone numbers, or contact-list access.

Android Auto Backup explicitly excludes `expend_auth_prefs.xml` so OAuth session credentials are never extracted into device backups.

## 2. Optional Google Sign-In, Google Drive Backup & Opt-In Live Groups
Cloud features are **100% optional** and only activated if you explicitly sign in or tap **Go live** inside a group:
- **Authentication:** Uses Firebase Authentication (`expend-ef2a8`) with Google Sign-In.
- **Google Drive Backup:** Requests only the hidden per-app folder scope (`https://www.googleapis.com/auth/drive.appdata`) to store `expend-cloud-sync-v1.json` in your personal Drive `appDataFolder`.
- **Opt-In Live Shared Circles (`Cloud Firestore`):** Only groups where you explicitly tap **Go live** upload that group's shared expenses, settlements, edit history, and comments to Firestore. Solo expenses, personal monthly budgets, and non-shared friends stay strictly on your device. Attached bill photos stay **local-only** in IndexedDB (never uploaded to cloud storage).
- **Zero-Server Receipt Links:** Sharing a read-only `r.html#...` web link encodes only that itemized summary inside the URL hash fragment — nothing is sent to or stored on a server.
- **Session Removal:** Tapping **Sign out** immediately clears cached tokens from `expend_auth_prefs` on your device.

## 3. Receipt Sharing
Generating a breakdown PNG receipt happens **entirely on-device** using the local HTML5 `<canvas>` API. Images are written temporarily to `<cacheDir>/share/` and exposed only to the app you explicitly select in the Android Sharesheet via `ExpendShareProvider` (`content://com.expend.app.fileprovider`). Stale cached receipt images are cleaned up automatically before writing the next receipt.

## 4. Network Requests & GitHub Releases Updates
When **Auto-check releases** is enabled (or when you tap **Check for updates**), `expend` queries GitHub's public REST API (`https://api.github.com/repos/ManasSoni-2009/expend/releases/latest`) over HTTPS to check for a newer APK release. All network traffic enforces HTTPS (`usesCleartextTraffic="false"`).

## 5. Rating & Feedback
App ratings and written feedback are saved **locally only** (`expend_feedback_v1`) unless you explicitly tap **Send via GitHub Issue** (which opens GitHub in your browser with a pre-filled draft) or **Email** (which opens your email app via `mailto:`). Attaching app version/platform details is opt-in via a visible toggle before opening either link.

## 6. Permissions
- `INTERNET` — Used only for optional Google Drive backup/restore and GitHub Releases update checks.
- `POST_NOTIFICATIONS` *(optional, Android 13+)* — Used solely to alert you when a new `expend` release is available.
- `REQUEST_INSTALL_PACKAGES` *(GitHub APK flavor only)* — Used strictly when you tap **Download & install** for a verified GitHub Release APK. *(A Google Play Store distribution build omits this permission and delegates updates to Google Play.)*

## 7. Data Deletion
- **Local data:** Open **Preferences → Data → Reset data → Clear all data** (or uninstall the app / clear app storage in Android Settings).
- **Cloud backup:** Sign out from **Preferences → Cloud backup** and remove `expend` from your Google Account → Third-party apps & services / Drive hidden app data.
- **Support / Questions:** Open an issue at https://github.com/ManasSoni-2009/expend/issues or email manassoni009@gmail.com.
