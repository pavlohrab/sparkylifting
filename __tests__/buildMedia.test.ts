import { spawnSync } from "child_process";
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

/** Runs build-media.mjs with only these programs in PATH, as shell scripts. */
function buildMedia(programs: Record<string, string>) {
  const bin = mkdtempSync(join(tmpdir(), "media-"));
  try {
    for (const [name, script] of Object.entries(programs)) {
      writeFileSync(join(bin, name), `#!/bin/sh\n${script}\n`);
      chmodSync(join(bin, name), 0o755);
    }
    const run = spawnSync(process.execPath, [join(__dirname, "../scripts/build-media.mjs")], {
      encoding: "utf8",
      env: { ...process.env, PATH: bin, CALLED: join(bin, "called") },
    });
    return {
      status: run.status,
      message: run.stderr.trim(),
      downloads: existsSync(join(bin, "called")),
    };
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
}

// A git that only writes down that it was called, so that nothing is downloaded.
const GIT = ': > "$CALLED"\nexit 1';
/** An ffmpeg that lists these encoders. */
const ffmpeg = (...encoders: string[]) =>
  encoders.map((name) => `echo " V....D ${name}  WebP image"`).join("\n");

test("without ffmpeg build-media.mjs stops before it downloads anything", () => {
  expect(buildMedia({ git: GIT })).toEqual({
    status: 1,
    message: "Missing ffmpeg. Install it and run node scripts/build-media.mjs again.",
    downloads: false,
  });
});

test("an ffmpeg without libwebp_anim stops build-media.mjs before the download", () => {
  expect(buildMedia({ git: GIT, ffmpeg: ffmpeg("libwebp") })).toEqual({
    status: 1,
    message:
      "Your ffmpeg has no libwebp_anim encoder. Install one with libwebp and run node scripts/build-media.mjs again.",
    downloads: false,
  });
});

test("with libwebp_anim build-media.mjs goes on to the dataset", () => {
  const result = buildMedia({ git: GIT, ffmpeg: ffmpeg("libwebp_anim", "libwebp") });
  expect(result.downloads).toBe(true);
});

test("without git build-media.mjs says so in one line", () => {
  expect(buildMedia({ ffmpeg: ffmpeg("libwebp_anim") })).toMatchObject({
    status: 1,
    message: "Missing git. Install it and run node scripts/build-media.mjs again.",
  });
});
