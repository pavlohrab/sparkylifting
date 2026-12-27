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

# The check after the build refuses another certificate, so ask for this one before the build.
# keytool takes the password from the environment, where ps does not show it.
if ! certificate="$("${JAVA_HOME:+$JAVA_HOME/bin/}keytool" -exportcert -alias sparkylifting \
  -keystore "$SPARKYLIFTING_STORE_FILE" -storepass:env SPARKYLIFTING_STORE_PASSWORD | sha256sum)"; then
  echo "keytool can't read the key in $SPARKYLIFTING_STORE_FILE" >&2
  exit 1
fi
certificate="${certificate%% *}"
if [ "$certificate" != "$(node -p 'require("./scripts/apk-allowed.json").certificate')" ]; then
  echo "The key has another certificate, $certificate." >&2
  echo 'To build with your own key, put it into "certificate" in scripts/apk-allowed.json.' >&2
  exit 1
fi

pnpm exec expo prebuild --platform android --clean --no-install
cd android
./gradlew :app:assembleRelease --max-workers=4 -PreactNativeArchitectures="${ABIS:-arm64-v8a}"
apk="$PWD/app/build/outputs/apk/release/app-release.apk"
node ../scripts/check-apk.mjs "$apk"
echo "APK: $apk"
