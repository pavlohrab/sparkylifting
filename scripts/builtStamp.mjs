/**
 * `built.json` beside the exercise media says what made the files of each folder, so that
 * a changed setting or commit of the dataset builds them again.
 */
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Empties each folder of `assets` whose files were not made with its `settings`. */
export function dropStale(assets, settings) {
  const stamp = path.join(assets, 'built.json');
  let built = {};
  try {
    built = JSON.parse(readFileSync(stamp, 'utf8'));
  } catch {
    // No stamp or a broken one: nothing says what made the files.
  }
  for (const [folder, wanted] of Object.entries(settings)) {
    if (JSON.stringify(built[folder]) === JSON.stringify(wanted)) continue;
    for (const name of readdirSync(path.join(assets, folder))) {
      rmSync(path.join(assets, folder, name));
    }
  }
  // Written after the removal, so a run that stops halfway removes them again.
  writeFileSync(stamp, `${JSON.stringify(settings, null, 2)}\n`);
}
