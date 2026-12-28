#!/usr/bin/env bash
set -euo pipefail

if [[ ! -d android ]]; then
  npx expo prebuild --platform android --no-install
fi
export NODE_ENV=production
(cd android && ./gradlew :app:assembleRelease --max-workers=2 "$@")
mkdir -p dist
cp android/app/build/outputs/apk/release/app-release.apk dist/Releases-android-preview.apk
