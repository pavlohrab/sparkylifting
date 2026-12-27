import { existsSync, readdirSync, readFileSync } from "fs";
import { basename, join } from "path";

const folder = join(__dirname, "../src/sparkyfitness");
const ORIGIN = /^\/\/ From SparkyFitness v\d+\.\d+\.\d+ \([0-9a-f]{9}\), shared\/src\/(\S+\.ts)$/;
const LICENSE = /^\/\/ Copyright and license: see LICENSE\. Changes: \S.*\.$/;

const COPIED = [
  "GymMachines.api.zod.ts",
  "adaptiveCoaching.ts",
  "dropSetCalculator.ts",
  "exerciseUnits.ts",
  "machineWeightStack.ts",
  "plateCalculator.ts",
  "progression.ts",
  "progressionEngine.ts",
  "setTargets.ts",
  "warmupSets.ts",
  "weightRamp.ts",
];

type File = { name: string; text: string };

/** The names of the files that don't start with the two lines of origin. */
function withoutOrigin(files: File[]): string[] {
  return files
    .filter(({ name, text }) => {
      const [origin = "", license = ""] = text.split("\n");
      const path = ORIGIN.exec(origin)?.[1];
      // types.ts has parts of several files, each under its own lines of origin.
      const itsOwn = path !== undefined && (basename(path) === name || name === "types.ts");
      return !itsOwn || !LICENSE.test(license);
    })
    .map(({ name }) => name);
}

const good = [
  "// From SparkyFitness v1.14.1 (cb7c3f260), shared/src/utils/made.ts",
  "// Copyright and license: see LICENSE. Changes: none.",
  "export const made = 1;",
].join("\n");

test("a file without the two lines of origin is named", () => {
  const files = [
    { name: "made.ts", text: good },
    { name: "none.ts", text: "export const none = 1;" },
    { name: "late.ts", text: `\n${good.replace("made.ts", "late.ts")}` },
    {
      name: "noLicense.ts",
      text: good.replace("made.ts", "noLicense.ts").replace(/\/\/ Copyright.*\n/, ""),
    },
    { name: "other.ts", text: good },
  ];
  expect(withoutOrigin(files)).toEqual(["none.ts", "late.ts", "noLicense.ts", "other.ts"]);
});

test("every file in src/sparkyfitness says where it comes from", () => {
  const names = existsSync(folder)
    ? readdirSync(folder, { recursive: true }).map(String).sort()
    : [];
  expect(names).toEqual([...COPIED, "types.ts"].sort());
  expect(
    withoutOrigin(names.map((name) => ({ name, text: readFileSync(join(folder, name), "utf8") }))),
  ).toEqual([]);
});
