/**
 * Draws the icon and the splash screen into assets/icon/, six PNG files of 1024 × 1024, and the
 * icon of the website. The five bands of `src/ui/Bands.tsx` wind round a weight plate.
 * It needs rsvg-convert. Run `node scripts/build-icon.mjs`, and commit the files.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SIZE = 1024;
const INK = "#12344d";
const SKY = "#a9d8ef";

// From the outside to the inside. The blue is darker than in Bands, so that it shows on the sky.
const BANDS = ["#2f7fb4", "#0b7a4b", "#93bf2f", "#fbd13d", "#f39a2e"];
const PITCH = 28;
const OUTER = 176;
const HOLE = 30;
const TILT = -32;
// The middle of the plate, from the middle of the picture. The bands leave at the top right.
const MIDDLE = { x: -20, y: 26 };

// `scale` is the size of one unit. Of the foreground, Android shows only about the middle two
// thirds, so it is that much smaller. `line` is how thick a band is: in one color, the gaps
// between them tell them apart. `end` is where the bands stop, else they run out of the picture.
const FILES = {
  icon: { background: SKY, hole: INK, scale: 2, line: PITCH },
  foreground: { hole: INK, scale: 1.333, line: PITCH },
  monochrome: { color: "#ffffff", scale: 1.333, line: 19 },
  notification: { color: "#ffffff", scale: 2.2, line: 18, end: 176 },
  splash: { hole: INK, scale: 1.65, line: PITCH, end: 176 },
  "splash-dark": { hole: "#eef6fa", scale: 1.65, line: PITCH, end: 176 },
};

function svg({ color, background, hole = color, scale, line, end = 900 }) {
  const bands = BANDS.map((own, i) => {
    const r = OUTER - i * PITCH;
    return `<path d="M${end} ${-r}H0A${r} ${r} 0 1 0 ${r} 0" stroke="${color ?? own}"/>`;
  });
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">`,
    background ? `<rect width="${SIZE}" height="${SIZE}" fill="${background}"/>` : "",
    `<g transform="translate(${SIZE / 2} ${SIZE / 2}) scale(${scale}) translate(${MIDDLE.x} ${MIDDLE.y}) rotate(${TILT})">`,
    `<g fill="none" stroke-width="${line}">`,
    ...bands,
    `</g><circle r="${HOLE}" fill="${hole}"/></g></svg>`,
  ].join("\n");
}

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "assets", "icon");
const work = mkdtempSync(path.join(tmpdir(), "icon-"));
try {
  mkdirSync(out, { recursive: true });
  for (const [name, look] of Object.entries(FILES)) {
    const source = path.join(work, `${name}.svg`);
    writeFileSync(source, svg(look));
    const png = path.join(out, `${name}.png`);
    const run = spawnSync("rsvg-convert", ["-o", png, source], { stdio: "inherit" });
    if (run.error?.code === "ENOENT") {
      throw new Error("rsvg-convert is missing. Install the package librsvg.");
    }
    if (run.status !== 0) throw new Error(`rsvg-convert failed on ${name}.svg`);
  }
  copyFileSync(path.join(out, "icon.png"), path.join(out, "..", "..", "site", "icon.png"));
} finally {
  rmSync(work, { recursive: true, force: true });
}
