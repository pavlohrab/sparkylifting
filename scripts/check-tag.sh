#!/usr/bin/env bash
# Stops a release whose tag doesn't agree with the version in package.json, or has no notes.
# Run it with: scripts/check-tag.sh v1.2.3
set -euo pipefail
cd "$(dirname "$0")/.."

stop() {
  echo "$1" >&2
  exit 1
}
tag="${1:?Usage: scripts/check-tag.sh <tag>}"
version="$(node -p 'require("./package.json").version')"
[ "$tag" = "v$version" ] ||
  stop "The tag $tag and the version $version in package.json differ. Set the version, commit it and tag that commit."
# app.config.ts makes the number for Android from these.
[[ "$version" =~ ^[0-9]+\.[0-9]{1,2}\.[0-9]{1,2}$ ]] ||
  stop "The version $version has to be like 1.2.3, with numbers up to 99 after the first."
# The notes of the release are those of the tag.
[ "$(git cat-file -t "refs/tags/$tag")" = tag ] ||
  stop "The tag $tag has no notes. Delete it and make it with git tag -a $tag."
