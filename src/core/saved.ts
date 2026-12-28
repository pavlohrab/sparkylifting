/**
 * What the screen after a save shows of a workout, and its picture. Nothing about a pain is in it,
 * and nothing that wasn't done.
 */
import { byId, type CatalogExercise } from "../catalog/types";
import { isHelp } from "./assisted";
import { gearOf, type GearKind } from "./gear";
import { PARTS } from "./poolParts";
import type { PoolPartId, Sport } from "./poolTypes";
import { kgLifted } from "./volume";
import type { DoneExercise, DoneSet, WorkoutRecord } from "./workoutTypes";

export type SavedSummary = {
  sessionId: string;
  sport: Sport;
  name: string;
  date: string;
  big: { value: number; unit: string };
  facts: { label: string; value: string }[];
  equipment: GearKind[];
  parts: PoolPartId[];
  /** What comes next in the plan, or empty. */
  next: string;
};

const MONTHS =
  "January February March April May June July August September October November December".split(
    " ",
  );

/** Exercises with one dumbbell, or with one that isn't lifted by each hand. */
const ONE_DUMBBELL =
  /goblet|pullover|overhead-triceps|squat-to|plie|sumo|glute-bridge|hip-thrust|waiter|leg-raise|leg-curl/;

/** Two dumbbells, so the weight of a set counts twice. */
const isPair = (exercise: CatalogExercise | undefined): boolean =>
  !!exercise &&
  exercise.laterality === "bilateral" &&
  gearOf(exercise) === "dumbbell" &&
  !ONE_DUMBBELL.test(exercise.id);

const working = ({ sets }: DoneExercise) => sets.filter(({ warmup }) => !warmup);

const liftedBy = (done: DoneExercise) => {
  const sets = working(done).map(({ kg, reps }) => ({
    ...{ kg, reps: reps ?? 0, warmup: false, done: true },
  }));
  return kgLifted(sets, isPair(byId(done.key)), done.key);
};

/** "3 × 40 kg" when the sets were the same, and else the most of them. */
function setsSaid(key: string, sets: DoneSet[]): string {
  const same = (values: number[]) => values.every((value) => value === values[0]);
  const said = (values: number[], unit: string, help = false) => {
    if (same(values)) return `${sets.length} × ${values[0]} ${unit}`;
    const most = help ? Math.min(...values) : Math.max(...values);
    return `${sets.length} sets, ${help ? "down" : "up"} to ${most} ${unit}`;
  };
  const weights = sets.map(({ kg }) => kg);
  if (weights.some((kg) => kg > 0)) {
    return isHelp(key) ? said(weights, "kg of help", true) : said(weights, "kg");
  }
  for (const [unit, amounts] of [
    ["reps", sets.map(({ reps }) => reps)],
    ["s", sets.map(({ seconds }) => seconds)],
  ] as const) {
    const known = amounts.filter((amount) => amount !== null);
    if (known.length === sets.length) return said(known, unit);
  }
  return `${sets.length} ${sets.length === 1 ? "set" : "sets"}`;
}

export function summaryOf(record: WorkoutRecord, next: string): SavedSummary {
  const { id, sport, name, date, startedAt, finishedAt } = record;
  const done = record.exercises.filter((exercise) => working(exercise).length > 0);
  const [, month, day] = date.split("-").map(Number);
  const minutes = Math.max(1, Math.round((Date.parse(finishedAt) - Date.parse(startedAt)) / 60000));
  const summary: SavedSummary = {
    ...{ sessionId: id, sport, name, next },
    date: `${day} ${MONTHS[(month ?? 1) - 1]}`,
    big: { value: 0, unit: "" },
    facts: [{ label: "Time", value: `${minutes} min` }],
    equipment: [],
    parts: [],
  };

  if (sport !== "lift") {
    summary.parts = [...new Set(done.map(({ key }) => key))].filter((key): key is PoolPartId =>
      Object.hasOwn(PARTS, key),
    );
    const meters = done.flatMap(working).reduce((sum, set) => sum + (set.meters ?? 0), 0);
    const count = summary.parts.length;
    summary.big = meters
      ? { value: meters, unit: "m swum" }
      : { value: count, unit: count === 1 ? "part done" : "parts done" };
    return summary;
  }

  const sets = done.reduce((sum, exercise) => sum + working(exercise).length, 0);
  // In hundredths, as in `kgLifted`
  const kg = Math.round(done.reduce((sum, exercise) => sum + liftedBy(exercise) * 100, 0)) / 100;
  if (kg > 0) {
    summary.big = { value: kg, unit: "kg lifted" };
    summary.facts.push({ label: "Sets", value: `${sets}` });
  } else {
    summary.big = { value: sets, unit: sets === 1 ? "set done" : "sets done" };
  }
  summary.facts.push(
    ...done.map((exercise) => ({
      label: exercise.name,
      value: setsSaid(exercise.key, working(exercise)),
    })),
  );
  const gear = done.flatMap(({ key }) => {
    const exercise = byId(key);
    return (exercise && gearOf(exercise)) ?? [];
  });
  summary.equipment = [...new Set(gear)];
  return summary;
}
