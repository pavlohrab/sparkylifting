#!/usr/bin/env bash
# Builds the signed APK with the key in ~/.config/sparkylifting.
# ABIS=x86_64 builds it for the emulator.
set -euo pipefail
cd "$(dirname "$0")/.."

signing_dir="$HOME/.config/sparkylifting"
# Without the key Gradle makes an APK that is not signed, and no phone installs it.
for file in release.keystore release.password; do
  if [ ! -r "$signing_dir/$file" ]; then
    echo "Missing $signing_dir/$file" >&2
    exit 1
  fi
done

export NODE_ENV=production
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export SPARKYLIFTING_STORE_FILE="$signing_dir/release.keystore"
SPARKYLIFTING_STORE_PASSWORD="$(cat "$signing_dir/release.password")"
export SPARKYLIFTING_STORE_PASSWORD

pnpm exec expo prebuild --platform android --clean --no-install
cd android
./gradlew :app:assembleRelease --max-workers=4 -PreactNativeArchitectures="${ABIS:-arm64-v8a}"
apk="$PWD/app/build/outputs/apk/release/app-release.apk"
node ../scripts/check-apk.mjs "$apk"
echo "APK: $apk"
