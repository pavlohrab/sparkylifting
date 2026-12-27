import { execFileSync } from "child_process";
import { readFileSync } from "fs";
import { join } from "path";

const root = join(__dirname, "..");
// Folders that can lie in the folder of the repo and are never part of it.
const FOLDERS = [".plan", ".superpowers", ".worktrees", "apk"];

test.each(FOLDERS)("git ignores %s/", (folder) => {
  const lines = readFileSync(join(root, ".gitignore"), "utf8").split("\n");
  expect(lines).toContain(`${folder}/`);
});

test.each(FOLDERS)("Prettier ignores %s/", (folder) => {
  const prettier = join(root, "node_modules/prettier/bin/prettier.cjs");
  // Without --ignore-path, Prettier reads .gitignore too and would pass on that alone.
  const args = ["--file-info", `${folder}/a.md`, "--ignore-path", ".prettierignore"];
  const info = execFileSync(process.execPath, [prettier, ...args], {
    cwd: root,
    encoding: "utf8",
  });
  expect(JSON.parse(info).ignored).toBe(true);
});
