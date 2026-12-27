/**
 * Writes `src/catalog/catalog.json` from the Open Exercises Dataset (CC BY 4.0) at a
 * fixed commit. Run it from anywhere: `node scripts/build-catalog.mjs`.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { format } from 'prettier';

import {
  CATALOG_FILES,
  COMMIT as PINNED,
  dataset,
  getDataset,
  REPOSITORY as UPSTREAM,
} from './dataset.mjs';

// The tests pass their own repository and commit.
const [repository = UPSTREAM, commit = PINNED] = process.argv.slice(2);
/** The number of exercises in the dataset at the fixed commit. */
const EXPECTED = 1157;

const here = path.dirname(fileURLToPath(import.meta.url));
const catalog = path.join(here, '../src/catalog');

/** The common exercises, the most common first. */
const COMMON = `barbell-bench-press barbell-back-squat barbell-deadlift
  lat-pulldown dumbbell-bench-press dumbbell-lateral-raise leg-press
  leg-extension barbell-romanian-deadlift seated-leg-curl lying-leg-curl
  pull-up push-up dumbbell-curl barbell-curl dumbbell-hammer-curl
  cable-triceps-pushdown cable-rope-triceps-pushdown cable-seated-row
  barbell-bent-over-row dumbbell-single-arm-row dumbbell-incline-bench-press
  barbell-incline-bench-press machine-chest-press pec-deck-fly
  cable-standing-chest-fly dumbbell-fly dumbbell-shoulder-press
  dumbbell-seated-shoulder-press barbell-overhead-press
  machine-shoulder-press dumbbell-arnold-press cable-lateral-raise
  machine-lateral-raise cable-face-pull dumbbell-reverse-fly
  barbell-hip-thrust machine-hip-thrust hack-squat dumbbell-goblet-squat
  dumbbell-bulgarian-split-squat dumbbell-walking-lunge
  dumbbell-forward-lunge dumbbell-romanian-deadlift
  machine-standing-calf-raise seated-calf-raise chin-up assisted-pull-up
  machine-lat-pulldown machine-seated-row machine-t-bar-row
  cable-straight-arm-pulldown barbell-shrug dumbbell-shrug ez-bar-curl
  ez-bar-preacher-curl dumbbell-incline-curl cable-curl
  cable-overhead-triceps-extension barbell-lying-triceps-extension
  dumbbell-overhead-triceps-extension barbell-close-grip-bench-press
  triceps-dip chest-dip bench-dip barbell-front-squat barbell-sumo-deadlift
  trap-bar-deadlift glute-bridge bodyweight-squat machine-hip-abduction
  machine-hip-adduction plank side-plank crunch cable-kneeling-crunch
  hanging-leg-raise hanging-knee-raise ab-wheel-rollout russian-twist dead-bug
  cable-pallof-press back-extension superman kettlebell-swing
  nordic-hamstring-curl bodyweight-standing-calf-raise`.split(/\s+/);

getDataset(repository, commit, CATALOG_FILES);

const types = readFileSync(path.join(catalog, 'types.ts'), 'utf8');

/** The quoted values of the declaration that `pattern` captures in `types.ts`. */
function values(pattern) {
  const found = types.match(pattern);
  if (!found) throw new Error(`types.ts has no ${pattern}`);
  return new Set([...found[1].matchAll(/'([^']+)'/g)].map((m) => m[1]));
}

const union = (name) => values(new RegExp(`type ${name} =([^;]+);`));
const muscles = union('Muscle');
const equipment = values(/const EQUIPMENT[^=]*= \[([^\]]*)\]/);
const patterns = union('Pattern');
const mechanics = union('Mechanic');
const lateralities = values(/laterality:([^;]+);/);
const categories = union('Category');
const metrics = union('Metric');

const read = (...parts) =>
  JSON.parse(readFileSync(path.join(dataset, ...parts), 'utf8'));

function record(file) {
  const exercise = read('exercises', file);
  const text = read('locales/en/exercises', file);
  const check = (field, known, found) => {
    for (const value of found) {
      if (value !== null && !known.has(value)) {
        throw new Error(
          `${text.name} (${exercise.id}): types.ts has no ${field} "${value}"`
        );
      }
    }
  };
  const pattern = exercise.pattern ?? null;
  const mechanic = exercise.mechanic ?? null;
  const laterality = exercise.laterality ?? null;
  const { primary, secondary } = exercise.muscles;
  check('muscle', muscles, [...primary, ...secondary]);
  check('equipment', equipment, exercise.equipment);
  check('pattern', patterns, [pattern]);
  check('mechanic', mechanics, [mechanic]);
  check('laterality', lateralities, [laterality]);
  check('category', categories, [exercise.category]);
  check('metric', metrics, exercise.metrics);
  const place = COMMON.indexOf(exercise.id);
  return {
    id: exercise.id,
    name: text.name,
    aliases: text.aliases,
    equipment: exercise.equipment,
    primary,
    secondary,
    pattern,
    mechanic,
    laterality,
    category: exercise.category,
    metrics: exercise.metrics,
    steps: text.steps,
    tips: text.tips,
    rank: place < 0 ? 0 : 40 - 0.3 * place,
  };
}

const records = readdirSync(path.join(dataset, 'exercises'))
  .filter((file) => file.endsWith('.json'))
  .map(record)
  .sort((a, b) => (a.id < b.id ? -1 : 1));

if (records.length !== EXPECTED) {
  console.error(
    `Expected ${EXPECTED} exercises, found ${records.length}. catalog.json is unchanged.`
  );
  process.exit(1);
}

// The generated file gets Prettier's layout.
writeFileSync(
  path.join(catalog, 'catalog.json'),
  await format(JSON.stringify(records, null, 2), { parser: 'json' })
);
console.log(`${records.length} exercises`);
