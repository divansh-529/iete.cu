# The Android app: IETE Student Forum

The app (package `online.isfcu.portal`) is a Trusted Web Activity. It opens https://portal.isfcu.online full screen in
Chrome's engine, so every change to the website shows up in the app without a new APK. Notifications come
from the website's Web Push (`backend/app/notifications/push.py`, `frontend/sw/sw.ts`).

Members download it from https://portal.isfcu.online/download/iete-student-forum.apk
(`frontend/public/download/`).

## Signing key

`C:\Users\divan\Desktop\ISF-app-signing\` holds `isf-app.keystore` and its password. It is not in this
repository. Keep a backup: without it the app can't be updated, and members would have to uninstall it and
install it again. The key's SHA-256 fingerprint is in `frontend/worker/index.js` (`/.well-known/assetlinks.json`);
without that match, the app shows an address bar.

## Rebuilding (only when the app itself changes: name, icon, colours)

Tools live in `%USERPROFILE%\.bubblewrap` (JDK 17, Android SDK, Bubblewrap CLI).

1. Change `twa-manifest.json` and raise `appVersionCode` (and `appVersion`).
2. `node %USERPROFILE%\.bubblewrap\cli\node_modules\@bubblewrap\cli\bin\bubblewrap.js update --skipVersionUpgrade`
3. Build. Bubblewrap's own `build` can't start Gradle from a folder with a comma in its path, so run it directly
   in PowerShell from this folder:
   ```
   $env:JAVA_HOME = "$HOME\.bubblewrap\jdk\jdk-17.0.21.1+2"; $env:ANDROID_HOME = "$HOME\.bubblewrap\android_sdk"
   .\gradlew.bat assembleRelease --no-daemon
   ```
4. Align and sign with `build-tools\36.1.0\zipalign` and `apksigner` (key alias `isf`), then copy the signed APK
   to `frontend/public/download/iete-student-forum.apk`.
