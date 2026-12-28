import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { Asset } from "expo-asset";
import { copyAsync, getInfoAsync, moveAsync } from "expo-file-system/legacy";

import { CATALOG } from "../src/catalog/types";

jest.mock("expo-asset", () => ({ Asset: { loadAsync: jest.fn() } }));
jest.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "file:///cache/",
  copyAsync: jest.fn(),
  getInfoAsync: jest.fn(),
  moveAsync: jest.fn(),
}));

const project = path.resolve(__dirname, "..");
const assets = path.join(project, "assets");
const folders = ["a", "t"].map((name) => path.join(assets, name));
const present = [path.join(project, "src/catalog/mediaFiles.ts"), ...folders].every((file) =>
  fs.existsSync(file),
);
const MISSING = "The exercise media are missing. Run node scripts/build-media.mjs.";
// A fresh clone has no media, and its test run stays green.
if (!present) console.warn(MISSING);
const describeMedia = present ? describe : describe.skip;
/** The built media can be there without the dataset they were built from. */
const GIF = path.join(project, "scripts/dataset/media/barbell-bench-press.gif");
const dataset = fs.existsSync(GIF);
const NO_DATASET = "The GIF of the dataset is missing. Run node scripts/build-media.mjs.";
if (present && !dataset) console.warn(NO_DATASET);
const itWithDataset = dataset ? it : it.skip;
const stillTest = "keeps the whole picture in the still, 128 px at the longest side";

/** Loaded on demand, because it imports the generated file. */
const media = () => require("../src/catalog/media") as typeof import("../src/catalog/media");

/** Width and height from the header of a GIF or a WebP. */
function shape(file: string): [number, number] {
  const data = fs.readFileSync(file);
  if (data.toString("latin1", 0, 3) === "GIF") {
    return [data.readUInt16LE(6), data.readUInt16LE(8)];
  }
  const chunk = data.toString("latin1", 12, 16);
  if (chunk === "VP8X") {
    return [data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1];
  }
  if (chunk === "VP8L") {
    const bits = data.readUInt32LE(21);
    return [(bits % 16384) + 1, (Math.floor(bits / 16384) % 16384) + 1];
  }
  return [data.readUInt16LE(26) % 16384, data.readUInt16LE(28) % 16384];
}

// Runs a copy of release.sh in an empty folder, so it needs no media.
it("release.sh stops without the exercise media", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "release-"));
  try {
    const script = path.join(root, "scripts/release.sh");
    fs.mkdirSync(path.dirname(script), { recursive: true });
    fs.copyFileSync(path.join(project, "scripts/release.sh"), script);
    // No signing key either, so the script cannot get as far as a build.
    const run = spawnSync("bash", [script], {
      encoding: "utf8",
      env: { ...process.env, HOME: root, ANDROID_HOME: root },
    });
    expect(run.status).toBe(1);
    expect(run.stderr.trim()).toBe(MISSING);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

const title = present ? "the exercise media" : `the exercise media (skipped: ${MISSING})`;

describeMedia(title, () => {
  const ids = CATALOG.map((e) => e.id);
  const files = () =>
    folders.flatMap((folder) => fs.readdirSync(folder).map((name) => path.join(folder, name)));
  const size = (file: string) => (fs.existsSync(file) ? fs.statSync(file).size : 0);

  it.each(folders)("holds a file for each of the 1,157 ids in %s", (folder) => {
    expect(ids).toHaveLength(1157);
    expect(ids.filter((id) => size(path.join(folder, `${id}.webp`)) === 0)).toEqual([]);
  });

  it("holds no file with an unknown id", () => {
    const known = new Set(ids.map((id) => `${id}.webp`));
    expect(files().filter((file) => !known.has(path.basename(file)))).toEqual([]);
  });

  it("is under 95 MB", () => {
    const total = files().reduce((sum, file) => sum + size(file), 0);
    expect(total).toBeLessThan(95_000_000);
  });

  itWithDataset(dataset ? stillTest : `${stillTest} (skipped: ${NO_DATASET})`, () => {
    const id = "barbell-bench-press";
    const [width, height] = shape(GIF);
    const still = shape(path.join(assets, `t/${id}.webp`));
    expect(Math.max(...still)).toBe(128);
    const scale = 128 / Math.max(width, height);
    expect(Math.abs(still[0] - width * scale)).toBeLessThanOrEqual(1);
    expect(Math.abs(still[1] - height * scale)).toBeLessThanOrEqual(1);
  });

  it("gives the still and the animation different sources", () => {
    const { animation, still } = media();
    const moving = animation("barbell-bench-press");
    const picture = still("barbell-bench-press");
    // Jest names the file in `testUri`, the app in `uri`.
    expect(JSON.stringify(moving)).toContain("a/barbell-bench-press.webp");
    expect(JSON.stringify(picture)).toContain("t/barbell-bench-press.webp");
  });

  it("gives the address of the animation on the phone", async () => {
    const localUri = "file:///cache/barbell-bench-press.webp";
    jest.mocked(Asset.loadAsync).mockResolvedValue([{ localUri } as Asset]);
    await expect(media().animationUri("barbell-bench-press")).resolves.toBe(localUri);
    const { ANIMATIONS } = require("../src/catalog/mediaFiles");
    expect(Asset.loadAsync).toHaveBeenCalledWith(ANIMATIONS["barbell-bench-press"]);
  });

  // In a release APK `localUri` is the name of an Android resource.
  it("copies a bundled resource to a file, once", async () => {
    jest
      .mocked(Asset.loadAsync)
      .mockResolvedValue([{ localUri: "barbell_bench_press", hash: "abc" } as Asset]);
    const copy = "file:///cache/barbell-bench-press-abc.webp";
    const info = jest.mocked(getInfoAsync);
    info.mockResolvedValueOnce({ exists: false } as never);
    info.mockResolvedValueOnce({ exists: true } as never);

    await expect(media().animationUri("barbell-bench-press")).resolves.toBe(copy);
    await expect(media().animationUri("barbell-bench-press")).resolves.toBe(copy);
    expect(copyAsync).toHaveBeenCalledTimes(1);
    expect(copyAsync).toHaveBeenCalledWith({
      from: "barbell_bench_press",
      to: `${copy}.part`,
    });
    expect(moveAsync).toHaveBeenCalledWith({
      from: `${copy}.part`,
      to: copy,
    });
  });

  it("copies once for two calls at the same moment", async () => {
    jest.mocked(Asset.loadAsync).mockResolvedValue([{ localUri: "plank", hash: "def" } as Asset]);
    jest.mocked(copyAsync).mockClear();
    jest.mocked(getInfoAsync).mockReset();
    jest.mocked(getInfoAsync).mockResolvedValue({ exists: false } as never);
    const copy = "file:///cache/plank-def.webp";

    await expect(
      Promise.all([media().animationUri("plank"), media().animationUri("plank")]),
    ).resolves.toEqual([copy, copy]);
    expect(copyAsync).toHaveBeenCalledTimes(1);
  });
});
