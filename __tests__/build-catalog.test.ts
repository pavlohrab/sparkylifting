import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const project = path.resolve(__dirname, "..");

// A git hook's GIT_DIR would point these commands at the app's own repository.
const env = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
) as NodeJS.ProcessEnv;

/**
 * A copy of the build script in its own git repository, beside a local dataset of one
 * exercise, so that no test needs the network or touches the real catalog.
 */
function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "build-catalog-"));
  const at = (...parts: string[]) => path.join(root, ...parts);
  const write = (file: string, content: string) => {
    fs.mkdirSync(path.dirname(at(file)), { recursive: true });
    fs.writeFileSync(at(file), content);
  };
  const git = (...args: string[]) => execFileSync("git", args, { env, encoding: "utf8" }).trim();
  const copy = (file: string) => write(file, fs.readFileSync(path.join(project, file), "utf8"));

  copy("scripts/build-catalog.mjs");
  copy("scripts/dataset.mjs");
  copy("src/catalog/types.ts");
  write("src/catalog/catalog.json", "old\n");
  fs.symlinkSync(path.join(project, "node_modules"), at("node_modules"));
  git("init", "--quiet", root);

  write(
    "source/exercises/plank.json",
    JSON.stringify({
      id: "plank",
      category: "strength",
      equipment: [],
      muscles: { primary: ["abs"], secondary: [] },
      metrics: ["duration"],
    }),
  );
  write(
    "source/locales/en/exercises/plank.json",
    JSON.stringify({ name: "Plank", aliases: [], steps: ["Hold."], tips: [] }),
  );
  write("source/taxonomy.json", "{}");
  git("init", "--quiet", at("source"));
  git("-C", at("source"), "add", ".");
  git(
    "-C",
    at("source"),
    "-c",
    "user.name=test",
    "-c",
    "user.email=test@example.com",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "--quiet",
    "--no-verify",
    "-m",
    "one exercise",
  );
  const commit = git("-C", at("source"), "rev-parse", "HEAD");

  const build = (source = at("source")) =>
    spawnSync(process.execPath, [at("scripts/build-catalog.mjs"), source, commit], {
      env,
      encoding: "utf8",
    });
  const read = (file: string) => fs.readFileSync(at(file), "utf8");
  const exists = (file: string) => fs.existsSync(at(file));
  const remove = () => fs.rmSync(root, { recursive: true, force: true });
  return { at, write, read, exists, build, remove };
}

describe("the catalog build script", () => {
  let box: ReturnType<typeof sandbox>;
  beforeEach(() => {
    box = sandbox();
  });
  afterEach(() => box.remove());

  /** The clone is complete and the script went on to count the records. */
  const expectFreshClone = (config: string) => {
    const run = box.build();
    expect(run.stderr).toContain("found 1");
    expect(box.exists("scripts/dataset/exercises/plank.json")).toBe(true);
    expect(box.exists("scripts/dataset.partial")).toBe(false);
    expect(box.read(".git/config")).toBe(config);
  };

  it("clones again over an empty dataset folder", () => {
    fs.mkdirSync(box.at("scripts/dataset"));
    expectFreshClone(box.read(".git/config"));
  });

  it("clones again over a half finished clone", () => {
    box.write("scripts/dataset/.git/config", "");
    box.write("scripts/dataset.partial/.git/config", "");
    expectFreshClone(box.read(".git/config"));
  });

  it("says in one line that it could not get the dataset", () => {
    const run = box.build(box.at("nowhere"));
    expect(run.status).toBe(1);
    expect(run.stderr.trim().split("\n")).toEqual([
      expect.stringMatching(/^Could not get the dataset from .*nowhere.*fatal:/),
    ]);
    expect(box.exists("scripts/dataset")).toBe(false);
  });

  it("says in one line that git is missing", () => {
    const run = spawnSync(process.execPath, [box.at("scripts/build-catalog.mjs")], {
      env: { ...env, PATH: box.at("no-programs") },
      encoding: "utf8",
    });
    expect(run.status).toBe(1);
    expect(run.stderr.trim()).toBe(
      "Missing git. Install it and run node scripts/build-catalog.mjs again.",
    );
  });

  it("keeps the old catalog when the number of records is not 1,157", () => {
    const run = box.build();
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("Expected 1157 exercises, found 1.");
    expect(box.read("src/catalog/catalog.json")).toBe("old\n");
  });
});
