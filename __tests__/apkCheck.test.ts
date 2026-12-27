import { execFileSync } from "child_process";
import { pathToFileURL } from "url";
import { join } from "path";

const script = pathToFileURL(join(__dirname, "../scripts/check-apk.mjs")).href;

const allowed = {
  certificate: "aa11",
  libraries: ["libhermesvm.so", "libreactnative.so"],
  permissions: ["android.permission.INTERNET"],
  arm64LimitMB: { withoutAnimations: 65, withAnimations: 160 },
};

const good = {
  bytes: 64_000_000,
  libraries: ["lib/arm64-v8a/libhermesvm.so", "lib/arm64-v8a/libreactnative.so"],
  permissions: ["android.permission.INTERNET"],
  certificates: ["aa11"],
  animations: 0,
};

/** Jest can't load an .mjs file, so Node runs the function. */
function problems(change: Partial<typeof good>): string[] {
  const code = `
    import fs from "node:fs";
    import { findProblems } from ${JSON.stringify(script)};
    const [apk, allowed] = JSON.parse(fs.readFileSync(0, "utf8"));
    console.log(JSON.stringify(findProblems(apk, allowed)));`;
  const output = execFileSync(process.execPath, ["--input-type=module", "-e", code], {
    encoding: "utf8",
    input: JSON.stringify([{ ...good, ...change }, allowed]),
  });
  return JSON.parse(output);
}

test("an APK with only what is allowed passes", () => {
  expect(problems({})).toEqual([]);
});

test("a library that nobody allowed fails with its name", () => {
  expect(problems({ libraries: [...good.libraries, "lib/arm64-v8a/librnskia.so"] })).toEqual([
    "library librnskia.so",
  ]);
});

test("a library in two builds of the same APK is named once", () => {
  const libraries = ["lib/x86_64/librnskia.so", "lib/x86/librnskia.so"];
  expect(problems({ libraries })).toEqual(["library librnskia.so"]);
});

test("a permission that nobody allowed fails with its name", () => {
  const permissions = [...good.permissions, "android.permission.CAMERA"];
  expect(problems({ permissions })).toEqual(["permission android.permission.CAMERA"]);
});

test("an arm64 APK without the animations may have 65 MB", () => {
  expect(problems({ bytes: 65_000_000 })).toEqual([]);
  expect(problems({ bytes: 66_000_000 })).toEqual([
    "size 66.0 MB, and the limit without the animations is 65 MB",
  ]);
});

test("an arm64 APK with the animations may have 160 MB", () => {
  expect(problems({ bytes: 160_000_000, animations: 1157 })).toEqual([]);
  expect(problems({ bytes: 161_000_000, animations: 1157 })).toEqual([
    "size 161.0 MB, and the limit with the animations is 160 MB",
  ]);
});

test("an APK for the emulator has no size limit", () => {
  expect(problems({ bytes: 200_000_000, libraries: ["lib/x86_64/libhermesvm.so"] })).toEqual([]);
});

test("an APK that is not signed, or with another key, fails", () => {
  expect(problems({ certificates: [] })).toEqual(["not signed"]);
  expect(problems({ certificates: ["bb22"] })).toEqual(["signed with another certificate, bb22"]);
});

test("an APK without any library was not read, so it fails", () => {
  expect(problems({ libraries: [] })).toEqual(["no native libraries, so this is not our app"]);
});
