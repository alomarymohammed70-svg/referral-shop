# Mobile Production Release Guide (`apps/mobile`)

This document describes how to build and sign production release artifacts for the Referral Shop Flutter app.

## 1. Production API Configuration (`API_BASE_URL`)

Release builds (`kReleaseMode`) require `--dart-define=API_BASE_URL=https://<api-domain>` (see `apps/mobile/lib/core/network/api_endpoints.dart`).

Requirements enforced in release mode:
- Must be provided via `--dart-define=API_BASE_URL=...`
- Must use `https://`
- Must NOT use `http://`, `localhost`, `127.0.0.1`, `::1`, or LAN IPs
- No silent fallback to development URLs exists in release builds

## 2. Android Release Signing & Keystore Handling

`apps/mobile/android/app/build.gradle.kts` does **not** fall back to debug signing for release builds. It requires either:

1. **Local/CI `android/key.properties` file** (gitignored in `apps/mobile/.gitignore`):
   ```properties
   storeFile=<path-to-upload-keystore.jks>
   storePassword=<keystore-password>
   keyAlias=<upload-key-alias>
   keyPassword=<key-password>
   ```
2. **Environment variables** (recommended for CI):
   - `ANDROID_KEYSTORE_PATH`
   - `ANDROID_KEYSTORE_PASSWORD`
   - `ANDROID_KEY_ALIAS`
   - `ANDROID_KEY_PASSWORD`

Keystore security rules:
- Never commit `android/key.properties`, `*.jks`, or `*.keystore` files to Git.
- Store the upload keystore and passwords in your secret manager / CI secrets.
- `apps/mobile/android/app/src/main/AndroidManifest.xml` already includes `android.permission.INTERNET` in the main manifest.

## 3. Exact Release Build Commands

From `apps/mobile`:

### Android App Bundle (Google Play)
```bash
flutter pub get
flutter test
flutter build appbundle --release --dart-define=API_BASE_URL=https://api.example.com
```

### Android APK (Direct Distribution / QA)
```bash
flutter pub get
flutter test
flutter build apk --release --dart-define=API_BASE_URL=https://api.example.com
```

Output artifacts:
- AAB: `apps/mobile/build/app/outputs/bundle/release/app-release.aab`
- APK: `apps/mobile/build/app/outputs/flutter-apk/app-release.apk`
