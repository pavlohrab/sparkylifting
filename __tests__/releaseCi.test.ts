import { execFileSync, spawnSync } from "child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";

import config, { versionCodeOf } from "../app.config";

const root = join(__dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "release-ci-"));
const home = join(dir, "home");
const signing = join(home, ".config/sparkylifting");
const secrets = {
  RELEASE_KEYSTORE: Buffer.from("made-up key").toString("base64"),
  RELEASE_PASSWORD: "only-for-this-test",
};

afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => rmSync(home, { recursive: true, force: true }));

describe("the version", () => {
  test("comes from package.json, with its number for Android", () => {
    const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(config.version).toBe(version);
    expect(config.android?.versionCode).toBe(versionCodeOf(version));
  });

  test("has a number that goes up with each version", () => {
    const codes = ["0.1.0", "0.1.1", "0.1.99", "0.2.0", "0.99.99", "1.0.0"].map(versionCodeOf);
    expect(codes).toEqual([100, 101, 199, 200, 9999, 10000]);
  });

  test.each(["1.0", "1.0.100", "1.100.0", "1.0.0-rc1", "0.0.0"])(
    "%s stops, because it has no number of its own",
    (version) => {
      expect(() => versionCodeOf(version)).toThrow(version);
    },
  );
});

describe("check-tag.sh", () => {
  const repo = join(dir, "repo");
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
      cwd: repo,
      stdio: "pipe",
    });
  const check = (tag: string) =>
    spawnSync("bash", [join(repo, "scripts/check-tag.sh"), tag], { encoding: "utf8" });
  const setVersion = (version: string) =>
    writeFileSync(join(repo, "package.json"), JSON.stringify({ version }));

  beforeAll(() => {
    mkdirSync(join(repo, "scripts"), { recursive: true });
    copyFileSync(join(root, "scripts/check-tag.sh"), join(repo, "scripts/check-tag.sh"));
    setVersion("1.2.3");
    git("init", "-q");
    git("add", ".");
    git("commit", "-qm", "first");
    git("tag", "-a", "v1.2.3", "-m", "notes");
    git("tag", "v1.2.4");
  });

  test("passes a tag with notes that agrees with package.json", () => {
    setVersion("1.2.3");
    expect(check("v1.2.3").status).toBe(0);
  });

  test("stops when the tag and package.json differ", () => {
    setVersion("1.3.0");
    const result = check("v1.2.3");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("The tag v1.2.3 and the version 1.3.0");
  });

  test("stops at a tag without notes", () => {
    setVersion("1.2.4");
    const result = check("v1.2.4");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("git tag -a v1.2.4");
  });

  test("stops at a version that Android has no number for", () => {
    setVersion("2.0.0-rc1");
    git("tag", "-a", "v2.0.0-rc1", "-m", "notes");
    const result = check("v2.0.0-rc1");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("1.2.3");
  });
});

describe("with-release-key.sh", () => {
  const keystore = join(signing, "release.keystore");
  const password = join(signing, "release.password");
  const run = (command: string[], more: Record<string, string> = {}) =>
    spawnSync("bash", [join(root, "scripts/with-release-key.sh"), ...command], {
      encoding: "utf8",
      env: { ...process.env, HOME: home, ...secrets, ...more },
    });

  test("the command finds the key, only for its owner, and it is gone afterwards", () => {
    const look = `stat -c %a "${keystore}" "${password}"; cat "${keystore}"; echo; cat "${password}"`;
    const result = run(["sh", "-c", look]);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe("600\n600\nmade-up key\nonly-for-this-test");
    expect(existsSync(keystore)).toBe(false);
    expect(existsSync(password)).toBe(false);
  });

  test("a command that fails leaves no key either, and its status is kept", () => {
    expect(run(["sh", "-c", "exit 7"]).status).toBe(7);
    expect(existsSync(keystore)).toBe(false);
    expect(existsSync(password)).toBe(false);
  });

  test("the command doesn't get the secrets themselves", () => {
    const result = run(["sh", "-c", 'echo "[$RELEASE_KEYSTORE$RELEASE_PASSWORD]"']);
    expect(result.stdout).toBe("[]\n");
  });

  test.each(["RELEASE_KEYSTORE", "RELEASE_PASSWORD"])(
    "without %s it stops and names it",
    (name) => {
      const result = run(["echo", "built"], { [name]: "" });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`The secret ${name} is missing.`);
      expect(result.stdout).toBe("");
      expect(existsSync(signing)).toBe(false);
    },
  );

  test("a keystore that is not base64 stops it, and is not printed", () => {
    const result = run(["echo", "built"], { RELEASE_KEYSTORE: "not*base64" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("RELEASE_KEYSTORE is not base64");
    expect(result.stdout + result.stderr).not.toContain("not*base64");
    expect(existsSync(keystore)).toBe(false);
  });

  test("never touches a key that is already there", () => {
    mkdirSync(signing, { recursive: true });
    writeFileSync(keystore, "my own key");
    const result = run(["echo", "built"]);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(readFileSync(keystore, "utf8")).toBe("my own key");
    expect(statSync(keystore).isFile()).toBe(true);
  });
});
