import { execFileSync, spawnSync } from "child_process";
import { createHash } from "crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";

const project = join(__dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "get-media-"));
const root = join(dir, "repo");

/** An archive as the release has it, with the media of these exercises. */
function archive(...ids: string[]) {
  const made = mkdtempSync(join(dir, "made-"));
  for (const folder of ["assets/a", "assets/t", "src/catalog"]) {
    mkdirSync(join(made, folder), { recursive: true });
  }
  for (const id of ids) {
    writeFileSync(join(made, `assets/a/${id}.webp`), "animation");
    writeFileSync(join(made, `assets/t/${id}.webp`), "still");
  }
  const lines = ids.flatMap((id) => [
    `require("../../assets/a/${id}.webp");`,
    `require("../../assets/t/${id}.webp");`,
  ]);
  writeFileSync(join(made, "src/catalog/mediaFiles.ts"), lines.join("\n"));
  writeFileSync(join(made, "CREDITS.txt"), "credits");
  const file = `${made}.tar`;
  execFileSync("tar", ["-cf", file, "-C", made, "assets", "src", "CREDITS.txt"]);
  const sha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
  return { url: `file://${file}`, sha256 };
}

const get = (url: string, sha256: string) =>
  spawnSync("bash", [join(root, "scripts/get-media.sh"), url, sha256], { encoding: "utf8" });

beforeEach(() => {
  rmSync(root, { recursive: true, force: true });
  mkdirSync(join(root, "scripts"), { recursive: true });
  mkdirSync(join(root, "src/catalog"), { recursive: true });
  copyFileSync(join(project, "scripts/get-media.sh"), join(root, "scripts/get-media.sh"));
  writeFileSync(
    join(root, "src/catalog/catalog.json"),
    JSON.stringify([{ id: "squat" }, { id: "plank" }]),
  );
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

test("unpacks the media of the release into the repository, without its credits", () => {
  const { url, sha256 } = archive("squat", "plank");
  expect(get(url, sha256).status).toBe(0);
  expect(readFileSync(join(root, "assets/a/plank.webp"), "utf8")).toBe("animation");
  expect(existsSync(join(root, "assets/t/squat.webp"))).toBe(true);
  expect(existsSync(join(root, "src/catalog/mediaFiles.ts"))).toBe(true);
  expect(existsSync(join(root, "CREDITS.txt"))).toBe(false);
});

test("unpacks nothing from a file with another checksum", () => {
  const result = get(archive("squat", "plank").url, "0".repeat(64));
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("checksum");
  expect(existsSync(join(root, "assets"))).toBe(false);
  expect(existsSync(join(root, "src/catalog/mediaFiles.ts"))).toBe(false);
});

test("stops at an exercise of the catalog that the archive has no media for", () => {
  const { url, sha256 } = archive("squat");
  const result = get(url, sha256);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("plank");
  expect(result.stderr).toContain("node scripts/build-media.mjs");
});

test("says what to do when the download fails", () => {
  const result = get(`file://${dir}/nothing.tar`, "0".repeat(64));
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("Run scripts/get-media.sh again");
});

test("the release of the media never starts the workflow of the app's releases", () => {
  const workflow = readFileSync(join(project, ".github/workflows/release.yml"), "utf8");
  const script = readFileSync(join(project, "scripts/get-media.sh"), "utf8");
  expect(workflow).toContain('tags: ["v*"]');
  expect(script).toMatch(/releases\/download\/(?!v)animations-\d+\//);
});
