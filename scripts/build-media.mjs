/**
 * Makes the animation and the still of every exercise in `catalog.json` from the GIFs of the
 * Open Exercises Dataset, and writes `mediaFiles.ts` with one `require` for each file.
 */
import { execFile, spawnSync } from "node:child_process";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { format, resolveConfig } from "prettier";

import { dropStale } from "./builtStamp.mjs";
import { CATALOG_FILES, COMMIT, dataset, getDataset, REPOSITORY } from "./dataset.mjs";

const HELP = `Usage: node scripts/build-media.mjs

Builds the exercise media in assets/a/ (animations) and assets/t/
(stills), and src/catalog/mediaFiles.ts. This one command does everything,
also in a fresh clone or a new worktree: it gets the dataset, adds the GIFs (518 MB,
downloaded once) and converts them. It needs git and ffmpeg. A second run skips
finished files, so a stopped run can go on. It builds a folder again when its settings
or the commit of the dataset have changed.`;

if (process.argv.includes("--help")) {
  console.log(HELP);
  process.exit(0);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const catalog = path.join(here, "../src/catalog");
const assets = path.join(here, "../assets");
/** Unfinished files, so that `a/` and `t/` only ever hold complete ones. */
const partial = path.join(assets, ".partial");
const AT_ONCE = 4;

/** The frame of the still, and the first frame for an animation that is shorter. */
const STILL_FRAMES = [6, 0];

const ANIMATION_ARGS = [
  "-vf",
  "fps=12,scale=400:-1",
  "-c:v",
  "libwebp_anim",
  "-loop",
  "0",
  "-quality",
  "55",
  "-compression_level",
  "3",
];
/** The whole picture, 128 px at its longest side. */
const STILL_SCALE = "scale=128:128:force_original_aspect_ratio=decrease";
const STILL_ARGS = ["-frames:v", "1", "-c:v", "libwebp", "-quality", "72"];

const ids = JSON.parse(readFileSync(path.join(catalog, "catalog.json"), "utf8")).map(
  (exercise) => exercise.id,
);

const run = promisify(execFile);
const ffmpeg = (input, output, ...args) =>
  run("ffmpeg", ["-v", "error", "-y", "-i", input, ...args, output]);

const isFinished = (file) => (statSync(file, { throwIfNoEntry: false })?.size ?? 0) > 0;

/** Writes `file` with `convert`, unless it is already there. */
async function make(file, convert) {
  if (isFinished(file)) return;
  const kind = path.basename(path.dirname(file));
  const draft = path.join(partial, `${kind}-${path.basename(file)}`);
  await convert(draft);
  renameSync(draft, file);
}

const animation = (gif) => (output) => ffmpeg(gif, output, ...ANIMATION_ARGS);

const still = (gif) => async (output) => {
  for (const frame of STILL_FRAMES) {
    await ffmpeg(gif, output, "-vf", `select='eq(n,${frame})',${STILL_SCALE}`, ...STILL_ARGS);
    if (isFinished(output)) return;
  }
  throw new Error("no frame for the still");
};

// Asked before the download, which takes long.
const encoders = spawnSync("ffmpeg", ["-hide_banner", "-encoders"], { encoding: "utf8" });
if (encoders.error) {
  console.error("Missing ffmpeg. Install it and run node scripts/build-media.mjs again.");
  process.exit(1);
}
if (!/\slibwebp_anim\s/.test(encoders.stdout)) {
  console.error(
    "Your ffmpeg has no libwebp_anim encoder. Install one with libwebp and run node scripts/build-media.mjs again.",
  );
  process.exit(1);
}

getDataset(REPOSITORY, COMMIT, [...CATALOG_FILES, "/media/*.gif"]);

rmSync(partial, { recursive: true, force: true });
for (const folder of ["a", "t", ".partial"]) {
  mkdirSync(path.join(assets, folder), { recursive: true });
}
dropStale(assets, {
  a: { commit: COMMIT, args: ANIMATION_ARGS },
  t: {
    commit: COMMIT,
    frames: STILL_FRAMES,
    args: [STILL_SCALE, ...STILL_ARGS],
  },
});
const known = new Set(ids.map((id) => `${id}.webp`));
for (const folder of ["a", "t"]) {
  for (const name of readdirSync(path.join(assets, folder))) {
    if (!known.has(name)) rmSync(path.join(assets, folder, name));
  }
}

const queue = [...ids];
const failed = [];
let done = 0;

async function work() {
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    const gif = path.join(dataset, "media", `${id}.gif`);
    try {
      await make(path.join(assets, "a", `${id}.webp`), animation(gif));
      await make(path.join(assets, "t", `${id}.webp`), still(gif));
    } catch (error) {
      failed.push(`${id}: ${String(error.stderr || error.message).trim()}`);
    }
    done += 1;
    if (done % 50 === 0 || done === ids.length) {
      console.log(`${done} of ${ids.length}`);
    }
  }
}

await Promise.all(Array.from({ length: AT_ONCE }, work));
rmSync(partial, { recursive: true, force: true });

if (failed.length > 0) {
  console.error(`Could not convert ${failed.length} exercises:\n${failed.join("\n")}`);
  process.exit(1);
}

const table = (name, folder) =>
  `export const ${name}: Record<string, number> = {${ids
    .map((id) => `${JSON.stringify(id)}: require('../../assets/${folder}/${id}.webp'),`)
    .join("\n")}};`;

const target = path.join(catalog, "mediaFiles.ts");
const source = [
  "// Made by scripts/build-media.mjs. Git ignores it.",
  table("ANIMATIONS", "a"),
  table("STILLS", "t"),
].join("\n\n");
writeFileSync(target, await format(source, { ...(await resolveConfig(target)), filepath: target }));
console.log(`Media of ${ids.length} exercises are ready.`);
