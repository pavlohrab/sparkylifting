/**
 * Draws the icon and the splash screen into assets/icon/, five PNG files of 1024 × 1024.
 * The barbell is that of `src/ui/WelcomeArt.tsx`, in one color and without the numbers.
 * It needs rsvg-convert. Run `node scripts/build-icon.mjs`, and commit the files.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SIZE = 1024;
const INK = "#12344d";
const SKY = "#a9d8ef";

// The right half, in the units of WelcomeArt, from the middle of the bar. Against the welcome
// screen, the plate of 1.25 kg is left out and the sleeve ends soon after the second plate,
// so that a small icon still shows two plates with a gap between them.
const HALF = 84;
const SHAPES = [
  { x: 0, width: HALF, height: 12, rx: 0 }, // bar, thicker than on the welcome screen to show in a small icon
  { x: 32, width: HALF - 32, height: 14, rx: 2 }, // sleeve
  { x: 31, width: 5, height: 18, rx: 2 }, // collar, against the first plate
  { x: 36, width: 17, height: 102.6, rx: 4 }, // 25 kg
  { x: 58, width: 16, height: 87.4, rx: 4 }, // 15 kg
];

// `width` is the barbell's share of the picture. Android cuts the foreground into its own shape,
// and 54% leaves clear room to the edge of the circle that all shapes show.
const FILES = {
  icon: { color: INK, width: 0.62, background: SKY },
  foreground: { color: INK, width: 0.54 },
  monochrome: { color: "#ffffff", width: 0.54 },
  splash: { color: INK, width: 0.8 },
  "splash-dark": { color: "#eef6fa", width: 0.8 },
};

function svg({ color, width, background }) {
  const scale = (width * SIZE) / (2 * HALF);
  const rects = SHAPES.flatMap((s) =>
    [s.x, -s.x - s.width].map(
      (x) =>
        `<rect x="${x}" y="${-s.height / 2}" width="${s.width}" height="${s.height}" rx="${s.rx}"/>`,
    ),
  );
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">`,
    background ? `<rect width="${SIZE}" height="${SIZE}" fill="${background}"/>` : "",
    `<g fill="${color}" transform="translate(${SIZE / 2} ${SIZE / 2}) scale(${scale})">`,
    ...rects,
    "</g></svg>",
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
} finally {
  rmSync(work, { recursive: true, force: true });
}
