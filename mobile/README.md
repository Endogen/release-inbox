# Releases for Android and iOS

The two apps share one React Native project built with Expo. The screens call the existing
Releases API directly. You need a running Releases server reachable from the phone over HTTPS.
Use its origin, such as `https://releases.example.org`, and your Releases username and password.

## Using the app

- Switch between Inbox, Snoozed, Read and Hidden. Search applies across views. Pull down to
  reload from the server or tap the sync icon to request a GitHub poll.
- Open a release to read the notes, see combined changes, browse files or view the README.
  Tap the version tag for release history. Links and downloads open in the system browser.
  On servers configured for Claude, tap the summary button to request a summary.
- Long-press an entry or use its menu to mark it read, snooze it, mute a repository, manage
  hide rules or unsubscribe. Read and snooze apply to the entry and its older matches in the
  current search. Selecting a different version from history acts on that version alone.
- Settings change the same inbox and notification preferences as the web app. Mobile refreshes
  while in use. For background alerts, use an existing server channel such as ntfy or Telegram.
  This client does not register with Apple or Google push services.

The app keeps the server address in Expo SecureStore. The native networking stack manages the
server's session cookie. The app checks for a valid session on launch and never saves the
password. Use **Settings → Sign out** before switching servers.

## Development

Use Node.js 24 and npm. Run these commands from `mobile/` inside the repository.
Metro also reads shared API types, snooze presets and file-size formatting from `../frontend/src`.
The web app needs no separate install or build.

```sh
npm ci
npm test
npm run typecheck
npx expo export --platform all
```

For development on a device or emulator, run `npm run android` or `npm run ios`. The latter
uses the iOS deployment target in `scripts/ios.xcconfig` for the generated pods as well.
After changing native dependencies or app configuration, regenerate the native projects with
`npx expo prebuild --clean --no-install`. This replaces the generated Android and iOS directories.
Keep native configuration in `app.json` or Expo config plugins.

## Standalone previews

The following commands use Bash and generate missing native projects. Both previews include
the JavaScript bundle and run without Metro.

| Platform | Local tools | Command | Output |
| --- | --- | --- | --- |
| Android | JDK 17, Android SDK 36, `ANDROID_HOME` set | `npm run build:android` | `dist/Releases-android-preview.apk` |
| iOS Simulator | macOS, Xcode, CocoaPods | `npm run build:ios` | `dist/Releases-ios-simulator-<arch>.zip` |

For a smaller Android build for ARM64 phones, use
`npm run build:android -- -PreactNativeArchitectures=arm64-v8a`. Install via
`adb install -r dist/Releases-android-preview.apk`. This preview uses the generated test
keystore. Configure your own signing credentials before distributing an Android release.

For iOS, unzip the archive and drag `Releases.app` onto a booted simulator of the same
architecture. An iPhone build requires signing. For local device testing, select your Apple
development team in Xcode and run `npm run ios -- --device`. The application identifier on
both platforms is `io.github.endogen.releaseinbox`.
