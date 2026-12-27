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
  const info = execFileSync(process.execPath, [prettier, "--file-info", `${folder}/a.md`], {
    cwd: root,
    encoding: "utf8",
  });
  expect(JSON.parse(info).ignored).toBe(true);
});
