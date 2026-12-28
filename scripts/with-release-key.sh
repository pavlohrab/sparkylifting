#!/usr/bin/env bash
# For GitHub, which has the key in two secrets: puts it where release.sh looks for it, runs the
# command and removes it again. Run it with: scripts/with-release-key.sh pnpm release
set -euo pipefail

stop() {
  echo "$1" >&2
  exit 1
}
for name in RELEASE_KEYSTORE RELEASE_PASSWORD; do
  [ -n "${!name:-}" ] ||
    stop "The secret $name is missing. Add it in the settings of the repository, under Secrets and variables, Actions."
done

dir="$HOME/.config/sparkylifting"
keystore="$dir/release.keystore"
password="$dir/release.password"
# The key of whoever runs this on their own computer must stay.
for file in "$keystore" "$password"; do
  [ ! -e "$file" ] || stop "$file is already there. Run pnpm release instead."
done

umask 077
mkdir -p "$dir"
trap 'rm -f "$keystore" "$password"' EXIT
base64 -d <<< "$RELEASE_KEYSTORE" > "$keystore" 2> /dev/null ||
  stop "The secret RELEASE_KEYSTORE is not base64. Make it again with base64 release.keystore."
printf '%s' "$RELEASE_PASSWORD" > "$password"
unset RELEASE_KEYSTORE RELEASE_PASSWORD
"$@"
