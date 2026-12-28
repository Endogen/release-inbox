#!/usr/bin/env bash
set -euo pipefail

if [[ ! -d ios ]]; then
  npx expo prebuild --platform ios --no-install
fi
(cd ios && pod install)
export NODE_ENV=production
output="${DERIVED_DATA_PATH:-$PWD/ios/build}"
xcodebuild -workspace ios/Releases.xcworkspace -scheme Releases \
  -configuration Release -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$output" -jobs 4 -xcconfig scripts/ios.xcconfig \
  ONLY_ACTIVE_ARCH=YES ARCHS="$(uname -m)"
app="$output/Build/Products/Release-iphonesimulator/Releases.app"
test -s "$app/main.jsbundle"
codesign --verify --deep "$app"
mkdir -p dist
ditto -c -k --keepParent "$app" "dist/Releases-ios-simulator-$(uname -m).zip"
