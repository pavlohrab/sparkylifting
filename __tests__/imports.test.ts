import { readdirSync, readFileSync } from "fs";
import { join, posix } from "path";
import ts from "typescript";

const root = join(__dirname, "..");
const libraries = Object.keys(
  JSON.parse(readFileSync(join(root, "package.json"), "utf8")).dependencies,
);

const OUTSIDE = "is outside src/ and the libraries of package.json";
const NOT_PURE = "is not for a pure file, which has no React, network or storage";
const ONLY_CORE = "is only for core/";
const ONLY_TARGETS = "is only for core/targets.ts";
const CLIENT = "is only for sync/ and services/liveConnection.ts";
const NOT_FOR_VIEWS = "is not for screens/ or ui/";

/**
 * The pure files: plain TypeScript without React, network or storage.
 * catalog/media.ts and mediaFiles.ts are left out, because they are about pictures.
 */
const PURE = /^src\/(core|sparkyfitness|catalog|examples)\/(?!media(Files)?(\.[cm]?[jt]sx?)?$).+/;

/**
 * The layers of the app. Each rule says which files it is about, what they must not import, and why.
 * `file` is a path such as src/ui/Button.tsx. `target` is what it imports: a library, or a path
 * without its ending, such as src/sync/http. The first rule that fits is reported.
 */
const RULES: {
  why: string;
  about: (file: string) => boolean;
  forbids: (target: string) => boolean;
}[] = [
  {
    why: NOT_PURE,
    // newUuid may import a library. The formulas of cardio are pure too, and the pool shares them.
    about: (file) => PURE.test(file),
    forbids: (target) =>
      !PURE.test(target) && !/^(zod|src\/newUuid|src\/cardio\/core\/calories)$/.test(target),
  },
  {
    why: ONLY_CORE,
    about: (file) => !/^src\/(core|sparkyfitness)\//.test(file),
    forbids: (target) => /^src\/sparkyfitness($|\/)/.test(target),
  },
  {
    why: ONLY_TARGETS,
    about: (file) => file !== "src/core/targets.ts",
    forbids: (target) => /^src\/sparkyfitness\/setTargets($|\.)/.test(target),
  },
  {
    why: CLIENT,
    about: (file) => !/^src\/(sync\/|services\/liveConnection\.ts$)/.test(file),
    forbids: (target) => target === "src/sync/http",
  },
  {
    why: NOT_FOR_VIEWS,
    // They don't get sparkyfitness/ either, which ONLY_CORE already says.
    about: (file) => /^src\/(screens|ui)\//.test(file),
    forbids: (target) => /^(expo-sqlite|src\/services\/store|src\/sync)($|\/|\.)/.test(target),
  },
];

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
    else if (ts.isImportTypeNode(node))
      add(ts.isLiteralTypeNode(node.argument) ? node.argument.literal : node.argument);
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

const isLocal = (from: string) => /^\.{1,2}(\/|$)/.test(from);

/** The path from the root of the repo that a local import of `file` means, without its ending. */
const targetOf = (file: string, from: string) =>
  posix.join(posix.dirname(file), from).replace(/\.[cm]?[jt]sx?$/, "");

function problem(file: string, from: string): string | null {
  const local = isLocal(from);
  const target = local ? targetOf(file, from) : from;
  const library = from.split("/", from.startsWith("@") ? 2 : 1).join("/");
  const picture = /^assets\/.+\.(webp|png)$/.test(target);
  if (local ? !target.startsWith("src/") && !picture : !libraries.includes(library)) return OUTSIDE;
  return RULES.find((rule) => rule.about(file) && rule.forbids(target))?.why ?? null;
}

/** What is wrong with the imports of one file. `file` is its path from the root of the repo. */
function problems(file: string, source: string): string[] {
  return importsOf(file, source).flatMap((from) => {
    const why = problem(file, from);
    return why ? [`${file}: ${from} ${why}`] : [];
  });
}

/**
 * The import cycles of some files, type imports too. A file for one platform counts as the file
 * without the platform, and an index as its folder, because an import names them that way.
 */
function cycles(sources: Record<string, string>): string[] {
  const moduleOf = (path: string) =>
    path.replace(/(\.(android|ios|native|web))?(\.[cm]?[jt]sx?)?$/, "").replace(/\/index$/, "");
  const imports = new Map<string, string[]>();
  for (const [file, source] of Object.entries(sources)) {
    const targets = importsOf(file, source)
      .filter(isLocal)
      .map((from) => moduleOf(targetOf(file, from)));
    imports.set(moduleOf(file), [...(imports.get(moduleOf(file)) ?? []), ...targets]);
  }
  const found: string[] = [];
  const done = new Set<string>();
  const follow = (name: string, path: string[]): void => {
    if (path.includes(name)) found.push([...path.slice(path.indexOf(name)), name].join(" -> "));
    else if (!done.has(name)) {
      imports.get(name)?.forEach((next) => follow(next, [...path, name]));
      done.add(name);
    }
  };
  [...imports.keys()].sort().forEach((name) => follow(name, []));
  return found;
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

test.each([
  ["src/catalog/made.ts", "react"],
  ["src/sparkyfitness/setTargets.ts", "../ui/Button"],
  ["src/examples/made.ts", "../services/store/db"],
])("%s is pure, so it is named when it imports %s", (file, from) => {
  expect(problems(file, `import { made } from "${from}";`)).toEqual([
    `${file}: ${from} ${NOT_PURE}`,
  ]);
});

test.each([
  ["src/screens/Made.tsx", "../services/store/db"],
  ["src/ui/Made.tsx", "../services/store"],
  ["src/ui/Made.tsx", "expo-sqlite"],
  ["src/screens/Made.tsx", "expo-sqlite/kv-store"],
  ["src/screens/Made.tsx", "../sync/index"],
  ["src/ui/Made.tsx", "../sync/http.android"],
  ["src/ui/Made.tsx", "../sync"],
])("%s is a view, so it is named when it imports %s", (file, from) => {
  expect(problems(file, `import { made } from "${from}";`)).toEqual([
    `${file}: ${from} ${NOT_FOR_VIEWS}`,
  ]);
});

test.each([
  ["src/core/made.ts", "../sparkyfitness/setTargets"],
  ["src/sparkyfitness/made.ts", "./setTargets"],
  ["src/core/made.ts", "../sparkyfitness/setTargets.ts"],
])("%s is named when it imports setTargets as %s", (file, from) => {
  expect(problems(file, `import type { A } from "${from}";`)).toEqual([
    `${file}: ${from} ${ONLY_TARGETS}`,
  ]);
});

test.each([
  [
    "two files",
    { "src/core/a.ts": 'import "./b";', "src/core/b.ts": 'import "./a";' },
    "src/core/a -> src/core/b -> src/core/a",
  ],
  [
    "a type import",
    { "src/core/a.ts": 'import "./b";', "src/core/b.ts": 'import type { A } from "./a";' },
    "src/core/a -> src/core/b -> src/core/a",
  ],
  [
    "three files, an index and a file for one platform",
    {
      "src/ui/a.tsx": 'export * from "../core";',
      "src/core/index.ts": 'import "./c";',
      "src/core/c.android.ts": 'import "../ui/a";',
    },
    "src/core -> src/core/c -> src/ui/a -> src/core",
  ],
])("a cycle of %s is named", (_name, files, cycle) => {
  expect(cycles(files)).toEqual([cycle]);
});

test("two ways to the same file are no cycle", () => {
  const files = {
    "src/a.ts": 'import "./b"; import "./c";',
    "src/b.ts": 'import "./c";',
    "src/c.ts": "",
  };
  expect(cycles(files)).toEqual([]);
});

test.each(["src/App.tsx", "src/ui/Made.tsx", "src/services/liveMade.ts", "src/sync/made.ts"])(
  "%s is named when it imports the target rules",
  (file) => {
    const from =
      file === "src/App.tsx" ? "./sparkyfitness/setTargets" : "../sparkyfitness/setTargets";
    expect(problems(file, `import { resolveLiveSetTargets } from "${from}";`)).toEqual([
      `${file}: ${from} ${ONLY_CORE}`,
    ]);
  },
);

test.each(["src/screens/Made.tsx", "src/services/liveMade.ts", "src/services/connectionTypes.ts"])(
  "%s is named when it imports the API client",
  (file) => {
    expect(problems(file, 'import { request } from "../sync/http";')).toEqual([
      `${file}: ../sync/http ${CLIENT}`,
    ]);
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
  expect(problems("src/ui/Made.tsx", source)).toEqual([
    `src/ui/Made.tsx: ../sparkyfitness/types ${ONLY_CORE}`,
  ]);
});

test("the end of a path makes no difference", () => {
  expect(
    problems("src/ui/Made.tsx", 'import "../sync/http.ts"; import "./../sync//http";'),
  ).toEqual([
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
  [
    "src/core/made.ts",
    'import { byId } from "../catalog/types"; import { newUuid } from "../newUuid";',
  ],
  ["src/core/targets.ts", 'import { resolveLiveSetTargets } from "../sparkyfitness/setTargets";'],
  ["src/newUuid.ts", 'import { Platform } from "react-native";'],
  ["src/catalog/media.ts", 'import { Image } from "react-native";'],
  [
    "src/screens/Made.tsx",
    'import { a } from "../core/targets"; import { b } from "../services/storeNames";',
  ],
  ["src/sparkyfitness/made.ts", 'import { made } from "./types";'],
  ["src/sync/made.ts", 'import { request } from "./http";'],
  ["src/services/liveConnection.ts", 'import { request } from "../sync/http";'],
  ["src/catalog/mediaFiles.ts", 'export const STILLS = { a: require("../../assets/t/a.webp") };'],
  [
    "src/ui/Made.tsx",
    'import { View } from "react-native"; import Swipe from "react-native-gesture-handler/Swipe";',
  ],
  ["src/ui/Made.tsx", '// import "../sync/http"\nconst text = \'import "../sync/http"\';'],
])("%s may contain: %s", (file, source) => {
  expect(problems(file, source)).toEqual([]);
});

test("every file in src/ keeps to its layer", () => {
  const files = readdirSync(join(root, "src"), { recursive: true })
    .map((name) => posix.join("src", String(name)))
    .filter((name) => /\.[cm]?[jt]sx?$/.test(name));
  expect(files).toContain("src/App.tsx");
  const sources = Object.fromEntries(
    files.map((file) => [file, readFileSync(join(root, file), "utf8")]),
  );
  expect(files.flatMap((file) => problems(file, sources[file]!))).toEqual([]);
  expect(cycles(sources)).toEqual([]);
});
