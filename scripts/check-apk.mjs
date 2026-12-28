// Stops a build with a library or permission that is not in apk-allowed.json, with Firebase or
// another service of Google, with too many megabytes, or signed with a key that is not ours.
// Run it with: node scripts/check-apk.mjs <apk>
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Phones have the first, the emulator the second.
const ARCHITECTURES = ["arm64-v8a", "x86_64"];
// Fewer pictures are not the exercises' animations, so they don't get the higher size limit.
const ALL_ANIMATIONS = 1000;
// Also a class of another library that is made for Firebase.
const GOOGLE = /com\.google\.|firebase|installreferrer/i;

/** What is wrong with the APK, one line for each. An empty list means that it passes. */
export function findProblems(apk, allowed) {
  const problems = [];

  if (apk.libraries.length === 0) {
    problems.push("no native libraries, so this is not our app");
  }
  const found = [
    ...new Set(
      apk.libraries.filter((file) => file.startsWith("lib/")).map((file) => file.split("/")[1]),
    ),
  ];
  if (apk.libraries.length > 0 && !(found.length === 1 && ARCHITECTURES.includes(found[0]))) {
    const what =
      found.length === 0
        ? "no library in lib/"
        : `architecture${found.length > 1 ? "s" : ""} ${found.join(" and ")}`;
    problems.push(`${what}, and an APK may have only ${ARCHITECTURES.join(" or only ")}`);
  }
  for (const name of new Set(apk.libraries.map((file) => path.posix.basename(file)))) {
    if (!allowed.libraries.includes(name)) problems.push(`library ${name}`);
  }
  for (const name of apk.permissions) {
    if (!allowed.permissions.includes(name)) problems.push(`permission ${name}`);
  }
  if (apk.manifestNames.length === 0) problems.push("no names in the manifest");
  for (const name of new Set(apk.manifestNames)) {
    // A name of Google passes only when the list has exactly it. We have one: the app that is Health
    // Connect up to Android 13, which ours has to be able to see.
    if (GOOGLE.test(name) && !allowed.manifestNames.includes(name))
      problems.push(`Google's ${name} in the manifest`);
  }

  // The emulator's APK is for x86_64 and never gets onto a phone.
  if (apk.libraries.some((file) => file.startsWith("lib/arm64-v8a/"))) {
    const { withAnimations, withoutAnimations } = allowed.arm64LimitMB;
    const [limit, which] =
      apk.animations >= ALL_ANIMATIONS ? [withAnimations, "with"] : [withoutAnimations, "without"];
    if (apk.bytes > limit * 1e6) {
      const size = (apk.bytes / 1e6).toFixed(1);
      problems.push(`size ${size} MB, and the limit ${which} the animations is ${limit} MB`);
    }
  }

  if (apk.certificates.length === 0) problems.push("not signed");
  for (const certificate of apk.certificates) {
    if (certificate !== allowed.certificate) {
      problems.push(
        `signed with another certificate, ${certificate}. ` +
          'For your own key, put it into "certificate" in scripts/apk-allowed.json',
      );
    }
  }
  return problems;
}

/** The newest build tools of the Android SDK. */
function findBuildTools() {
  const sdk = process.env.ANDROID_HOME || path.join(os.homedir(), "Android/Sdk");
  const dir = path.join(sdk, "build-tools");
  const versions = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  const newest = versions.sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1);
  if (!newest) {
    throw new Error(`No Android build tools in ${dir}. Install them, or set ANDROID_HOME.`);
  }
  return path.join(dir, newest);
}

function run(tool, args) {
  const result = spawnSync(tool, args, { encoding: "utf8", maxBuffer: 1024 ** 3 });
  if (result.error?.code === "ENOENT") throw new Error(`Missing ${tool}`);
  if (result.error) throw result.error;
  return result;
}

function aapt2(tools, ...args) {
  const { status, stdout, stderr } = run(path.join(tools, "aapt2"), args);
  if (status !== 0) throw new Error(`aapt2 can't read the APK: ${stderr}`);
  return stdout;
}

/** The SHA-256 of every certificate that signed the APK, or none when it is not signed. */
function readCertificates(tools, apk) {
  const { status, stdout, stderr } = run(path.join(tools, "apksigner"), [
    "verify",
    "--print-certs",
    apk,
  ]);
  if (status !== 0) {
    if (`${stdout}${stderr}`.includes("DOES NOT VERIFY")) return [];
    if (status === 127) throw new Error("apksigner needs Java, and there is none in PATH");
    throw new Error(`apksigner can't check the APK: ${stderr}`);
  }
  const found = [...stdout.matchAll(/certificate SHA-256 digest: ([0-9a-f]{64})/g)];
  if (found.length === 0) throw new Error("apksigner names no certificate");
  return [...new Set(found.map(([, digest]) => digest))];
}

/** The names of all files in a zip, from the list at its end. */
function readFileNames(zip) {
  const bytes = fs.readFileSync(zip);
  const end = bytes.lastIndexOf("PK\x05\x06");
  if (end < 0) throw new Error(`${zip} is not an APK`);
  const names = [];
  let at = bytes.readUInt32LE(end + 16);
  for (let left = bytes.readUInt16LE(end + 10); left > 0; left--) {
    if (bytes.readUInt32LE(at) !== 0x02014b50) throw new Error(`${zip} has a broken file list`);
    const [name, extra, comment] = [28, 30, 32].map((field) => bytes.readUInt16LE(at + field));
    names.push(bytes.toString("utf8", at + 46, at + 46 + name));
    at += 46 + name + extra + comment;
  }
  return names;
}

/** Every .so in the APK, also outside lib/, where code can still load it. */
export function readLibraries(apk) {
  return readFileNames(apk).filter((file) => file.endsWith(".so"));
}

/** The name of every part of the manifest, from what aapt2 prints of it. */
export function readManifestNames(tree) {
  return [...tree.matchAll(/^\s*A: \S*\/android:name\(0x[0-9a-f]+\)="([^"]+)"/gm)].map(
    ([, name]) => name,
  );
}

function readApk(apk) {
  const tools = findBuildTools();
  const permissions = aapt2(tools, "dump", "permissions", apk);
  if (!permissions.startsWith("package: ")) throw new Error("aapt2 names no package");
  return {
    bytes: fs.statSync(apk).size,
    libraries: readLibraries(apk),
    permissions: [...permissions.matchAll(/^uses-permission[^:]*: name='([^']+)'/gm)].map(
      ([, name]) => name,
    ),
    manifestNames: readManifestNames(
      aapt2(tools, "dump", "xmltree", "--file", "AndroidManifest.xml", apk),
    ),
    certificates: readCertificates(tools, apk),
    // Android shortens the paths in the APK, and only its table still has the names. React Native
    // calls assets/a/plank.webp drawable/assets_a_plank.
    animations: new Set(
      aapt2(tools, "dump", "resources", apk).match(/\b(?:drawable|raw)\/assets_a_\w+/g),
    ).size,
  };
}

function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Usage: node scripts/check-apk.mjs <apk>");
  if (!fs.existsSync(file)) throw new Error(`Missing ${file}`);
  const allowed = JSON.parse(fs.readFileSync(new URL("apk-allowed.json", import.meta.url), "utf8"));
  const apk = readApk(file);
  const problems = findProblems(apk, allowed);
  if (problems.length > 0) {
    const list = problems.map((problem) => `  ${problem}`).join("\n");
    throw new Error(`${file} has what scripts/apk-allowed.json doesn't allow:\n${list}`);
  }
  const size = (apk.bytes / 1e6).toFixed(1);
  console.log(`APK checked: ${size} MB, ${apk.animations} animations, only what we allow`);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
