import { execFileSync, spawnSync } from "child_process";
import { createHash } from "crypto";
import {
  chmodSync,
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

const PASSWORD = "only-for-this-test";
const env = { ...process.env, STORE_PASSWORD: PASSWORD };
const dir = mkdtempSync(join(tmpdir(), "release-"));
const signing = join(dir, "home/.config/sparkylifting");
const keystore = join(signing, "release.keystore");
let certificate = "";

/** Empty stand-ins for the exercise media, which release.sh asks for. */
function addMedia() {
  for (const folder of ["src/catalog", "assets/a", "assets/t"]) {
    mkdirSync(join(dir, folder), { recursive: true });
  }
  writeFileSync(join(dir, "src/catalog/mediaFiles.ts"), "");
}

/** A program in PATH that writes down its arguments. */
function fakeProgram(name: string, then: string) {
  const file = join(dir, "bin", name);
  writeFileSync(file, `#!/bin/sh\necho "$@" >> "${dir}/${name}.args"\n${then}\n`);
  chmodSync(file, 0o755);
}

beforeAll(() => {
  for (const folder of [signing, join(dir, "bin"), join(dir, "scripts"), join(dir, "android")]) {
    mkdirSync(folder, { recursive: true });
  }
  addMedia();
  const keytool = execFileSync("sh", ["-c", "command -v keytool"], { encoding: "utf8" }).trim();
  const key = [
    "-keystore",
    keystore,
    "-storepass:env",
    "STORE_PASSWORD",
    "-alias",
    "sparkylifting",
  ];
  execFileSync(
    keytool,
    ["-genkeypair", ...key, "-keyalg", "RSA", "-dname", "CN=test", "-validity", "1"],
    { env, stdio: "pipe" },
  );
  certificate = createHash("sha256")
    .update(execFileSync(keytool, ["-exportcert", ...key], { env }))
    .digest("hex");
  writeFileSync(join(signing, "release.password"), `${PASSWORD}\n`);
  copyFileSync(join(__dirname, "../scripts/release.sh"), join(dir, "scripts/release.sh"));
  fakeProgram("keytool", `exec "${keytool}" "$@"`);
  // The build starts with pnpm, so this one ends it there unless a test lets it through.
  fakeProgram("pnpm", 'exit "${PNPM_STATUS:-42}"');
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Runs release.sh with the test's key, up to the build. */
function release(allowedCertificate: string, more: Record<string, string> = {}) {
  rmSync(join(dir, "pnpm.args"), { force: true });
  writeFileSync(
    join(dir, "scripts/apk-allowed.json"),
    JSON.stringify({ certificate: allowedCertificate }),
  );
  const PATH = `${join(dir, "bin")}:${process.env.PATH}`;
  const result = spawnSync("bash", [join(dir, "scripts/release.sh")], {
    encoding: "utf8",
    env: { ...process.env, HOME: join(dir, "home"), PATH, JAVA_HOME: "", ...more },
  });
  const built = existsSync(join(dir, "pnpm.args"));
  return { status: result.status, output: result.stdout + result.stderr, built };
}

test("a key with another certificate stops release.sh before the build", () => {
  const result = release("bb22");
  expect(result).toMatchObject({ status: 1, built: false });
  expect(result.output).toContain('"certificate" in scripts/apk-allowed.json');
  expect(result.output).toContain(certificate);
});

test("with the key of the allowed certificate the build starts", () => {
  expect(release(certificate)).toMatchObject({ status: 42, built: true });
});

test("the password of the key is in no message and on no command line", () => {
  const { output } = release("bb22");
  expect(output).not.toContain(PASSWORD);
  const commands = readFileSync(join(dir, "keytool.args"), "utf8");
  expect(commands).toContain("-storepass:env");
  expect(commands).not.toContain(PASSWORD);
});

test("a key that can't be read stops release.sh before the build", () => {
  writeFileSync(join(signing, "release.password"), "wrong\n");
  const result = release(certificate);
  expect(result).toMatchObject({ status: 1, built: false });
  expect(result.output).toContain("keytool can't read the key");
  // keytool's own reason, which it prints on stdout.
  expect(result.output).toContain("keystore password was incorrect");
  writeFileSync(join(signing, "release.password"), `${PASSWORD}\n`);
});

test.each(["src/catalog/mediaFiles.ts", "assets/a", "assets/t"])(
  "without %s release.sh stops before the build",
  (missing) => {
    rmSync(join(dir, missing), { recursive: true });
    const result = release(certificate);
    addMedia();
    expect(result).toMatchObject({ status: 1, built: false });
    expect(result.output).toContain("The exercise media are missing");
  },
);

test("after the build release.sh runs the check of the APK, and fails with it", () => {
  writeFileSync(join(dir, "android/gradlew"), "#!/bin/sh\n");
  chmodSync(join(dir, "android/gradlew"), 0o755);
  writeFileSync(
    join(dir, "scripts/check-apk.mjs"),
    "console.log(`checked ${process.argv[2]}`);\nprocess.exit(7);\n",
  );
  const result = release(certificate, { PNPM_STATUS: "0" });
  expect(result.status).toBe(7);
  expect(result.output).toContain("android/app/build/outputs/apk/release/app-release.apk");
  expect(result.output).not.toContain("APK: ");
});
