# Fashionista for Android

The live website (`extra.siteUrl` in `app.json`) in a full-screen Expo app. Everything people see is the website, so a site deploy reaches the app at once; a new app build is only needed when this folder changes.

What the app adds to the website:

- its own icon and splash screen
- the Android back button moves back through the site, and leaves the app from the first page
- WhatsApp, phone, email and Instagram links open in those apps; other sites open in the browser
- the site's Share button opens the Android share sheet
- an offline screen with Try again
- photo and video uploads use the site's own file picker (gallery and files; no camera permission)

Sign-in stays in the app. Links in emails (confirming an address, resetting a password) open in the phone's browser. After confirming, people come back to the app and sign in with their password.

## Building (EAS, in Expo's cloud)

Needs an Expo account and an access token (expo.dev → Settings → Access tokens) in `EXPO_TOKEN`.

```bash
cd mobile
npm install
EAS_NO_VCS=1 npx eas-cli@latest build -p android --profile preview      # installable APK + download link
EAS_NO_VCS=1 npx eas-cli@latest build -p android --profile production   # AAB for the Play Store
```

`EAS_NO_VCS=1` uploads only this folder. Without it, EAS uploads the whole repository and may try to install the website's packages.

The first build creates the app's signing key and stores it with Expo. Keep that: every later update, and the Play Store listing, must be signed with the same key.

The build includes only ARM code (`buildArchs` in `app.json`, via expo-build-properties): that's every real Android phone, and it halves the APK (about 33 MB instead of 68 MB). The emulator-only x86 code is left out.

Before each new build for people who already have the app, raise `android.versionCode` in `app.json` by 1. The package name `ng.fashionista.app` can't change once the app is on the Play Store.

## Checks

```bash
npx tsc --noEmit
npx expo lint
npx expo-doctor
```
