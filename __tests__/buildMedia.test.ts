import { spawnSync } from "child_process";
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

test("without ffmpeg build-media.mjs stops before it downloads anything", () => {
  const bin = mkdtempSync(join(tmpdir(), "media-"));
  try {
    // A git that only writes down that it was called, so that nothing is downloaded.
    writeFileSync(join(bin, "git"), `#!/bin/sh\n: > "${bin}/called"\nexit 1\n`);
    chmodSync(join(bin, "git"), 0o755);
    const run = spawnSync(process.execPath, [join(__dirname, "../scripts/build-media.mjs")], {
      encoding: "utf8",
      env: { ...process.env, PATH: bin },
    });
    expect(run.status).toBe(1);
    expect(run.stderr.trim()).toBe(
      "Missing ffmpeg. Install it and run node scripts/build-media.mjs again.",
    );
    expect(existsSync(join(bin, "called"))).toBe(false);
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
});
