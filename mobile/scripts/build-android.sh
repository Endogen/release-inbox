#!/usr/bin/env bash
set -euo pipefail

if [[ ! -d android ]]; then
  npx expo prebuild --platform android --no-install
fi
export NODE_ENV=production
# Gradle reuses the JavaScript bundle if only app.json or ../frontend has changed.
(cd android && ./gradlew :app:createBundleReleaseJsAndAssets --rerun :app:assembleRelease \
  --max-workers=2 "$@")
mkdir -p dist
cp android/app/build/outputs/apk/release/app-release.apk dist/Releases-android-preview.apk
