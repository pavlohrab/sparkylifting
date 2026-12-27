import { readdirSync, readFileSync } from "fs";
import { join, posix } from "path";
import ts from "typescript";

const root = join(__dirname, "..");
const libraries = Object.keys(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).dependencies);

const OUTSIDE = "is outside src/ and the libraries of package.json";
const NOT_PURE = "is not for core/, which has no React, network or storage";
const RULES = "is only for core/";
const CLIENT = "is only for sync/ and services/liveConnection.ts";

/** Every path or library that a file imports, also for a type, a re-export or a require. */
function importsOf(file: string, source: string): string[] {
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  let jsx = false;
  const add = (from: ts.Node | undefined) => {
    if (from) found.push(ts.isStringLiteralLike(from) ? from.text : from.getText());
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) add(node.moduleSpecifier);
    else if (ts.isExternalModuleReference(node)) add(node.expression);
    else if (ts.isImportTypeNode(node)) add(ts.isLiteralTypeNode(node.argument) ? node.argument.literal : node.argument);
    else if (ts.isCallExpression(node)) {
      const { expression } = node;
      const isRequire = ts.isIdentifier(expression) && expression.text === "require";
      if (isRequire || expression.kind === ts.SyntaxKind.ImportKeyword) add(node.arguments[0]);
    } else if (ts.isJsxOpeningLikeElement(node) || ts.isJsxFragment(node)) jsx = true;
    ts.forEachChild(node, visit);
  };
  visit(parsed);
  // The build adds this import to every file with JSX.
  return jsx ? [...found, "react/jsx-runtime"] : found;
}

/** What `core/` may import. catalog/media.ts is left out, because it is about pictures. */
const PURE = /^(zod|src\/(core|sparkyfitness|catalog|examples)\/(?!media(Files)?$).+|src\/newUuid)$/;

function problem(file: string, from: string): string | null {
  const local = /^\.{1,2}(\/|$)/.test(from);
  const target = local ? posix.join(posix.dirname(file), from).replace(/\.[cm]?[jt]sx?$/, "") : from;
  const library = from.split("/", from.startsWith("@") ? 2 : 1).join("/");
  const picture = /^assets\/.+\.(webp|png)$/.test(target);
  if (local ? !target.startsWith("src/") && !picture : !libraries.includes(library)) return OUTSIDE;
  if (file.startsWith("src/core/") && !PURE.test(target)) return NOT_PURE;
  if (/^src\/sparkyfitness(\/|$)/.test(target) && !/^src\/(core|sparkyfitness)\//.test(file)) return RULES;
  if (target === "src/sync/http" && !/^src\/(sync\/|services\/liveConnection\.ts$)/.test(file)) return CLIENT;
  return null;
}

/** What is wrong with the imports of one file. `file` is its path from the root of the repo. */
function problems(file: string, source: string): string[] {
  return importsOf(file, source).flatMap((from) => {
    const why = problem(file, from);
    return why ? [`${file}: ${from} ${why}`] : [];
  });
}

test.each([
  ["../../scripts/made", OUTSIDE],
  ["../../__tests__/helpers/made", OUTSIDE],
  ["../../assets/made", OUTSIDE],
  ["/made", OUTSIDE],
  ["fs", OUTSIDE],
  ["typescript", OUTSIDE],
  ["@workspace/shared", OUTSIDE],
])("a file in src/ that imports %s is named", (from, why) => {
  expect(problems("src/ui/Made.tsx", `import { made } from "${from}";`)).toEqual([
    `src/ui/Made.tsx: ${from} ${why}`,
  ]);
});

test.each([
  "react",
  "react-native",
  "zustand",
  "expo-sqlite",
  "expo-file-system/legacy",
  "../sync/server",
  "../services/store/db",
  "../ui/Button",
  "../screens/Train",
  "../theme",
  "../catalog/media",
])("a file in core/ that imports %s is named", (from) => {
  expect(problems("src/core/made.ts", `import { made } from "${from}";`)).toEqual([
    `src/core/made.ts: ${from} ${NOT_PURE}`,
  ]);
});

test("a component in core/ is named, because its JSX needs React without an import", () => {
  expect(problems("src/core/Made.tsx", "export const Made = () => <></>;")).toEqual([
    `src/core/Made.tsx: react/jsx-runtime ${NOT_PURE}`,
  ]);
});

test.each(["src/App.tsx", "src/ui/Made.tsx", "src/services/liveMade.ts", "src/sync/made.ts"])(
  "%s is named when it imports the target rules",
  (file) => {
    const from = file === "src/App.tsx" ? "./sparkyfitness/setTargets" : "../sparkyfitness/setTargets";
    expect(problems(file, `import { resolveLiveSetTargets } from "${from}";`)).toEqual([`${file}: ${from} ${RULES}`]);
  },
);

test.each(["src/screens/Made.tsx", "src/services/liveMade.ts", "src/services/connectionTypes.ts"])(
  "%s is named when it imports the API client",
  (file) => {
    expect(problems(file, 'import { request } from "../sync/http";')).toEqual([`${file}: ../sync/http ${CLIENT}`]);
  },
);

test.each([
  ["a type import", 'import type { A } from "../sparkyfitness/types";'],
  ["a type among values", 'import { type A } from "../sparkyfitness/types";'],
  ["an import without names", 'import "../sparkyfitness/types";'],
  ["a re-export", 'export { a } from "../sparkyfitness/types";'],
  ["a re-export of all", 'export * from "../sparkyfitness/types";'],
  ["a type re-export", 'export type { A } from "../sparkyfitness/types";'],
  ["a dynamic import", 'const load = () => import("../sparkyfitness/types");'],
  ["a dynamic import in a template", "const load = () => import(`../sparkyfitness/types`);"],
  ["a type from an import", 'type A = import("../sparkyfitness/types").A;'],
  ["a require", 'const a = require("../sparkyfitness/types");'],
  ["an import with equals", 'import a = require("../sparkyfitness/types");'],
])("%s counts as an import", (_name, source) => {
  expect(problems("src/ui/Made.tsx", source)).toEqual([`src/ui/Made.tsx: ../sparkyfitness/types ${RULES}`]);
});

test("the end of a path makes no difference", () => {
  expect(problems("src/ui/Made.tsx", 'import "../sync/http.ts"; import "./../sync//http";')).toEqual([
    `src/ui/Made.tsx: ../sync/http.ts ${CLIENT}`,
    `src/ui/Made.tsx: ./../sync//http ${CLIENT}`,
  ]);
});

test("an import with a computed path is named, because nobody can check it", () => {
  expect(problems("src/ui/Made.tsx", 'const a = require("./" + name);')).toEqual([
    `src/ui/Made.tsx: "./" + name ${OUTSIDE}`,
  ]);
});

test.each([
  ["src/core/made.ts", 'import { z } from "zod";'],
  ["src/core/made.ts", 'import { byId } from "../catalog/types"; import { newUuid } from "../newUuid";'],
  ["src/core/made.ts", 'import { resolveLiveSetTargets } from "../sparkyfitness/setTargets";'],
  ["src/sparkyfitness/made.ts", 'import { made } from "./types";'],
  ["src/sync/made.ts", 'import { request } from "./http";'],
  ["src/services/liveConnection.ts", 'import { request } from "../sync/http";'],
  ["src/catalog/mediaFiles.ts", 'export const STILLS = { a: require("../../assets/t/a.webp") };'],
  ["src/ui/Made.tsx", 'import { View } from "react-native"; import Swipe from "react-native-gesture-handler/Swipe";'],
  ["src/ui/Made.tsx", '// import "../sync/http"\nconst text = \'import "../sync/http"\';'],
])("%s may contain: %s", (file, source) => {
  expect(problems(file, source)).toEqual([]);
});

test("every file in src/ keeps to its layer", () => {
  const files = readdirSync(join(root, "src"), { recursive: true })
    .map((name) => posix.join("src", String(name)))
    .filter((name) => /\.[cm]?[jt]sx?$/.test(name));
  expect(files).toContain("src/App.tsx");
  expect(files.flatMap((file) => problems(file, readFileSync(join(root, file), "utf8")))).toEqual([]);
});
