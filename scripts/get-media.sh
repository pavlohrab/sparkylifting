#!/usr/bin/env bash
# Gets the finished exercise media from their release on GitHub into assets/ and src/catalog/.
# build-media.mjs makes them from the GIFs, and is only needed to change them.
# Another archive is given as: scripts/get-media.sh <url> <sha256>
set -euo pipefail
cd "$(dirname "$0")/.."

url="${1:-https://github.com/pavlohrab/sparkylifting/releases/download/animations-1/exercise-animations.tar}"
sha256="${2:-9ca36c70b64e5ff26ee7b25669c444c41109f0b62096ce42accb6aa71b6615d2}"

stop() {
  echo "$1" >&2
  exit 1
}
archive="$(mktemp)"
trap 'rm -f "$archive"' EXIT
curl --fail --silent --show-error --location --retry 3 --output "$archive" "$url" ||
  stop "Could not download the exercise media. Run scripts/get-media.sh again."
found="$(sha256sum < "$archive")"
[ "${found%% *}" = "$sha256" ] ||
  stop "The downloaded media have another checksum, ${found%% *}. Run scripts/get-media.sh again."
tar -xf "$archive" --exclude=CREDITS.txt

# The catalog can have grown since the archive was made.
node - <<'JS'
const fs = require("node:fs");
const listed = fs.readFileSync("src/catalog/mediaFiles.ts", "utf8");
const missing = JSON.parse(fs.readFileSync("src/catalog/catalog.json", "utf8"))
  .map(({ id }) => id)
  .filter((id) =>
    ["a", "t"].some((folder) => {
      const file = `assets/${folder}/${id}.webp`;
      return !fs.existsSync(file) || !listed.includes(file);
    }),
  );
if (missing.length > 0) {
  console.error(
    `${missing.length} exercises of the catalog have no media in the archive: ` +
      `${missing.slice(0, 5).join(", ")}. Run node scripts/build-media.mjs, ` +
      "and put a new archive into scripts/get-media.sh.",
  );
  process.exit(1);
}
console.log("The exercise media are ready.");
JS
