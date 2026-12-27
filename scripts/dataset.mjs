/**
 * Gets the Open Exercises Dataset (CC BY 4.0) into `scripts/dataset/`, at a fixed
 * commit, for the scripts that build the catalog and the media.
 */
import { execFileSync } from "node:child_process";
import { renameSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPOSITORY = "https://github.com/laurentwu/open-exercises-dataset";
export const COMMIT = "02e4fd1";

export const dataset = path.join(path.dirname(fileURLToPath(import.meta.url)), "dataset");

/** The files that the catalog is built from. */
export const CATALOG_FILES = ["/exercises/", "/locales/en/exercises/", "/taxonomy.json"];

/** Runs git, and ends the script with one line when git fails. */
function git(repository, ...args) {
  try {
    execFileSync("git", args, { stdio: "pipe" });
  } catch (error) {
    if (error.code === "ENOENT") {
      const script = path.basename(process.argv[1]);
      console.error(`Missing git. Install it and run node scripts/${script} again.`);
      process.exit(1);
    }
    const lines = String(error.stderr ?? "").split("\n");
    const reason = lines.find((line) => /^(fatal|error):/.test(line)) ?? error.message;
    console.error(`Could not get the dataset from ${repository}: ${reason}`);
    process.exit(1);
  }
}

/** Whether `dataset/` is a clone that has the commit. */
function isCloned(commit) {
  // `--git-dir` keeps git from answering for the repository around an incomplete clone.
  try {
    execFileSync(
      "git",
      [`--git-dir=${path.join(dataset, ".git")}`, "cat-file", "-e", `${commit}^{commit}`],
      { stdio: "ignore" },
    );
    return true;
  } catch {
    return false;
  }
}

/** Checks out `files`, as sparse-checkout patterns, of `commit`. */
export function getDataset(repository, commit, files) {
  if (!isCloned(commit)) {
    // An interrupted clone stays under the temporary name, and the next run starts over.
    const partial = `${dataset}.partial`;
    rmSync(partial, { recursive: true, force: true });
    git(repository, "clone", "--filter=blob:none", "--no-checkout", repository, partial);
    rmSync(dataset, { recursive: true, force: true });
    renameSync(partial, dataset);
  }
  // A sparse checkout fetches the missing files in one batch, a checkout of paths one by one.
  git(repository, "-C", dataset, "sparse-checkout", "set", "--no-cone", ...files);
  git(repository, "-C", dataset, "checkout", "--quiet", commit);
}
