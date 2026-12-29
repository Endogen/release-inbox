# Releases for Android and iOS

The two apps share one React Native project built with Expo. The screens call the existing
Releases API directly. You need a running Releases server reachable from the phone over HTTPS.
Use its origin, such as `https://releases.example.org`, and your Releases username and password.

## Using the app

- Switch between Inbox, Snoozed, Read and Hidden. Search applies across views. Pull down to
  reload from the server or tap the sync icon to request a GitHub poll. Both confirm with a
  short vibration. Tap the active tab again to scroll to the top.
- In Inbox and Snoozed, swipe left to mark an entry and its older matches as read. Swipe
  right to review an unsubscribe confirmation. Completed actions slide the entry off that
  edge and close the gap. A short swipe, cancellation or failed request restores the entry.
- After you mark an entry as read, snooze it, mute its repository or unsubscribe, a bar offers
  Undo for six seconds. Read and unsubscribe are sent to the server once that time is over, or
  as soon as you leave the app or sign out.
- Open a release to read the notes, see combined changes, browse files or view the README.
  Tap the version tag for release history. Links and downloads open in the system browser.
  On servers configured for Claude, tap the summary button to request a summary.
- Long-press an entry or use its menu to mark it read, snooze it, mute a repository, manage
  hide rules or unsubscribe. Read and snooze apply to the entry and its older matches in the
  current search. Selecting a different version from history acts on that version alone.
- Settings sync inbox preferences, including the badge preference for supported web and desktop
  apps. You can check the server's delivery channels and send a test to all configured ones.
- On Android, **Settings → Notify on this phone** looks for new releases while the app is closed
  and reminds you when a snooze ends. It follows the same preferences and mutes as the server's
  notifications. Android decides when the check runs: usually every 15 to 45 minutes, less often
  while the phone lies unused, and not at all after a force stop until you open the app again. To be
  notified right away, or on iOS, use a server channel such as ntfy or Telegram. With both on
  one phone, you are notified twice. The apps don't register with Apple or Google push services.
- Theme, star counts, row density, date format and the opening tab are saved on this device.
  Choose What’s new to open combined changes when available. Other entries open on Notes.
- On Android, the app asks GitHub for a newer version when it starts and offers the download.
  **Settings → App updates** turns this off or checks on demand. The browser downloads the APK.

The app keeps the server address in Expo SecureStore. The native networking stack manages the
server's session cookie. The app checks for a valid session on launch and never saves the
password. **Settings → Sign out** keeps the saved address and disables session restoration
until you sign in again.

## Development

Use Node.js 24 and npm. Run these commands from `mobile/` inside the repository.
Metro reads shared types, display preferences and formatting helpers from `../frontend/src`.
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

The local Expo module in `modules/inbox-navigation` provides Android's Material 3 navigation
bar and the UIKit `UITabBar` on iOS. Use a native build for either platform. Expo Go does
not include this module.

`modules/release-alerts` shows the notifications on Android. The background check is an
`expo-background-task`, excluded from the iOS build in `package.json`. That library is built
from source with a fix from Expo SDK 58 in `patches/`, which `npm ci` applies. Remove both when
updating to SDK 58. To run the check without waiting, leave the app with the home button and
force its job:
`adb shell cmd jobscheduler run -f io.github.endogen.releaseinbox <job>`. The job number is in
`adb shell dumpsys jobscheduler io.github.endogen.releaseinbox`.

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

The update check looks for an `.apk` in this repository's releases. To replace the APK of an
existing release, increase `versionCode` in `app.json` and name the build in the asset's label:
`gh release upload v0.8.2 "Releases.apk#Android app for ARM64 (build 5)"`. Installed apps can't
notice the new build without that label.

For iOS, unzip the archive and drag `Releases.app` onto a booted simulator of the same
architecture. An iPhone build requires signing. For local device testing, select your Apple
development team in Xcode and run `npm run ios -- --device`. The application identifier on
both platforms is `io.github.endogen.releaseinbox`.
