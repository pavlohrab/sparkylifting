import { execFileSync } from "child_process";
import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { pathToFileURL } from "url";
import { join } from "path";

const script = pathToFileURL(join(__dirname, "../scripts/check-apk.mjs")).href;

const allowed = {
  certificate: "aa11",
  libraries: ["libhermesvm.so", "libreactnative.so"],
  permissions: ["android.permission.INTERNET"],
  arm64LimitMB: { withoutAnimations: 65, withAnimations: 160 },
  manifestNames: ["com.google.android.apps.healthdata"],
};

const good = {
  bytes: 64_000_000,
  libraries: ["lib/arm64-v8a/libhermesvm.so", "lib/arm64-v8a/libreactnative.so"],
  permissions: ["android.permission.INTERNET"],
  manifestNames: ["app.sparkylifting.MainActivity"],
  certificates: ["aa11"],
  animations: 0,
};

/** Jest can't load an .mjs file, so Node runs the function. */
function run(name: string, ...args: unknown[]) {
  const code = `
    import fs from "node:fs";
    import * as check from ${JSON.stringify(script)};
    const args = JSON.parse(fs.readFileSync(0, "utf8"));
    console.log(JSON.stringify(check.${name}(...args)));`;
  const output = execFileSync(process.execPath, ["--input-type=module", "-e", code], {
    encoding: "utf8",
    input: JSON.stringify(args),
  });
  return JSON.parse(output);
}

function problems(change: Partial<typeof good>): string[] {
  return run("findProblems", { ...good, ...change }, allowed);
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
  expect(problems({ libraries })).toEqual([
    "architectures x86_64 and x86, and an APK may have only arm64-v8a or only x86_64",
    "library librnskia.so",
  ]);
});

test("an APK for two architectures fails with their names", () => {
  const libraries = ["lib/arm64-v8a/libhermesvm.so", "lib/x86_64/libhermesvm.so"];
  expect(problems({ libraries })).toEqual([
    "architectures arm64-v8a and x86_64, and an APK may have only arm64-v8a or only x86_64",
  ]);
});

test("an APK for another architecture fails with its name", () => {
  expect(problems({ libraries: ["lib/armeabi-v7a/libhermesvm.so"] })).toEqual([
    "architecture armeabi-v7a, and an APK may have only arm64-v8a or only x86_64",
  ]);
});

test("an APK with no library in lib/ is for no architecture, so it fails", () => {
  expect(problems({ libraries: ["assets/libhermesvm.so"] })).toEqual([
    "no library in lib/, and an APK may have only arm64-v8a or only x86_64",
  ]);
});

/** A zip with only the list of files at its end, which is all that is read of it. */
function fakeApk(names: string[]): string {
  const entries = names.map((name) => {
    const entry = Buffer.alloc(46 + name.length);
    entry.writeUInt32LE(0x02014b50);
    entry.writeUInt16LE(name.length, 28);
    entry.write(name, 46);
    return entry;
  });
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06");
  end.writeUInt16LE(names.length, 10);
  const file = join(mkdtempSync(join(tmpdir(), "apk-")), "fake.apk");
  writeFileSync(file, Buffer.concat([...entries, end]));
  return file;
}

test("a .so anywhere in the APK is a native library", () => {
  const apk = fakeApk([
    "classes.dex",
    "lib/x86_64/libhermesvm.so",
    "assets/libfrida.so",
    "libroot.so",
    "assets/notes.so.txt",
  ]);
  expect(run("readLibraries", apk)).toEqual([
    "lib/x86_64/libhermesvm.so",
    "assets/libfrida.so",
    "libroot.so",
  ]);
});

test("a permission that nobody allowed fails with its name", () => {
  const permissions = [...good.permissions, "android.permission.CAMERA"];
  expect(problems({ permissions })).toEqual(["permission android.permission.CAMERA"]);
});

// As aapt2 prints it, from an APK with Firebase in it.
const MANIFEST = `N: android=http://schemas.android.com/apk/res/android (line=2)
  E: manifest (line=2)
    A: package="app.sparkylifting" (Raw: "app.sparkylifting")
      E: uses-permission (line=11)
        A: http://schemas.android.com/apk/res/android:name(0x01010003)="android.permission.INTERNET" (Raw: "android.permission.INTERNET")
      E: application (line=51)
        A: http://schemas.android.com/apk/res/android:name(0x01010003)="app.sparkylifting.MainApplication" (Raw: "app.sparkylifting.MainApplication")
          E: service (line=121)
            A: http://schemas.android.com/apk/res/android:name(0x01010003)="expo.modules.notifications.service.ExpoFirebaseMessagingService" (Raw: "expo.modules.notifications.service.ExpoFirebaseMessagingService")
            A: http://schemas.android.com/apk/res/android:exported(0x01010010)=false
              E: intent-filter (line=124)
                  E: action (line=125)
                    A: http://schemas.android.com/apk/res/android:name(0x01010003)="com.google.firebase.MESSAGING_EVENT" (Raw: "com.google.firebase.MESSAGING_EVENT")
          E: meta-data (line=238)
            A: http://schemas.android.com/apk/res/android:name(0x01010003)="com.google.android.gms.version" (Raw: "com.google.android.gms.version")
`;

test("every name in the manifest is read", () => {
  expect(run("readManifestNames", MANIFEST)).toEqual([
    "android.permission.INTERNET",
    "app.sparkylifting.MainApplication",
    "expo.modules.notifications.service.ExpoFirebaseMessagingService",
    "com.google.firebase.MESSAGING_EVENT",
    "com.google.android.gms.version",
  ]);
});

test("Firebase and the services of Google in the manifest fail with their names", () => {
  const manifestNames = run("readManifestNames", MANIFEST);
  expect(problems({ manifestNames })).toEqual([
    "Google's expo.modules.notifications.service.ExpoFirebaseMessagingService in the manifest",
    "Google's com.google.firebase.MESSAGING_EVENT in the manifest",
    "Google's com.google.android.gms.version in the manifest",
  ]);
});

// Android 13 and older have Health Connect as an app of its own, and ours has to see it.
test("a name of Google in the list passes, and only that exact name", () => {
  const manifestNames = [
    "com.google.android.apps.healthdata",
    "com.google.android.apps.healthdata.Service",
  ];
  expect(problems({ manifestNames })).toEqual([
    "Google's com.google.android.apps.healthdata.Service in the manifest",
  ]);
});

test("a manifest without names was not read, so it fails", () => {
  expect(problems({ manifestNames: [] })).toEqual(["no names in the manifest"]);
});

test("an arm64 APK without the animations may have 65 MB", () => {
  expect(problems({ bytes: 65_000_000 })).toEqual([]);
  expect(problems({ bytes: 66_000_000 })).toEqual([
    "size 66.0 MB, and the limit without the animations is 65 MB",
  ]);
});

test("the limit of 160 MB counts only from 1,000 pictures of the exercises", () => {
  expect(problems({ bytes: 66_000_000, animations: 1 })).toEqual([
    "size 66.0 MB, and the limit without the animations is 65 MB",
  ]);
  expect(problems({ bytes: 66_000_000, animations: 999 })).toEqual([
    "size 66.0 MB, and the limit without the animations is 65 MB",
  ]);
  expect(problems({ bytes: 66_000_000, animations: 1000 })).toEqual([]);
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
  expect(problems({ certificates: ["bb22"] })).toEqual([
    'signed with another certificate, bb22. For your own key, put it into "certificate" in scripts/apk-allowed.json',
  ]);
});

test("an APK without any library was not read, so it fails", () => {
  expect(problems({ libraries: [] })).toEqual(["no native libraries, so this is not our app"]);
});
