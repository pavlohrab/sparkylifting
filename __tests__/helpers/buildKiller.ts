import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import ts from "typescript";

const root = join(__dirname, "../..");

/** Puts a file and all that it imports into `built` as JavaScript, for a process without Jest. */
function build(built: string, file: string) {
  const target = join(built, relative(root, file).replace(/\.ts$/, ".js"));
  if (existsSync(target)) return;
  mkdirSync(dirname(target), { recursive: true });
  if (file.endsWith(".json")) return copyFileSync(file, target);
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  writeFileSync(target, outputText);
  for (const [, from] of outputText.matchAll(/require\("(\.[^"]+)"\)/g)) {
    const path = join(dirname(file), from!);
    build(built, path.endsWith(".json") ? path : `${path}.ts`);
  }
}

export type Killer = ReturnType<typeof buildKiller>;

/** Runs `killAt.ts` in a process of its own. */
export function buildKiller() {
  const built = mkdtempSync(join(tmpdir(), "kill-"));
  build(built, join(__dirname, "killAt.ts"));
  const crypto = join(built, "node_modules/expo-crypto");
  mkdirSync(crypto, { recursive: true });
  writeFileSync(
    join(crypto, "index.js"),
    'exports.randomUUID = () => require("node:crypto").randomUUID();',
  );
  const script = join(built, "__tests__/helpers/killAt.js");
  return {
    run: (path: string, action: string, at: number) =>
      spawnSync(process.execPath, [script, path, action, String(at)], { encoding: "utf8" }),
    remove: () => rmSync(built, { recursive: true }),
  };
}
