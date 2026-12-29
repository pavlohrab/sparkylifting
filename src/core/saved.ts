/**
 * What the screen after a save shows of a workout, and its picture. Nothing about a pain is in it,
 * and nothing that wasn't done.
 */
import { ofMinutes } from "./overview";
import { type Muscle } from "../catalog/types";
import { isHelp } from "./assisted";
import { kcalText } from "./poolCalories";
import { swimParts } from "./pastSwims";
import { poolMinutes } from "./poolParts";
import { poolPartOf } from "./poolSession";
import type { PoolPart, PoolPartId, Sport } from "./poolTypes";
import { metersSwum, steadyPace } from "./swimNow";
import type { ExerciseMuscles } from "./routineTypes";
import { setsPerMuscle, workoutKg } from "./volume";
import type { DoneExercise, DoneSet, WorkoutRecord } from "./workoutTypes";

export type SavedSummary = {
  sessionId: string;
  sport: Sport | "cardio";
  name: string;
  date: string;
  /** `isAbout`: some meters were swum by time and are an estimate. */
  big: { value: number; unit: string; isAbout?: boolean };
  facts: { label: string; value: string }[];
  parts: PoolPartId[];
  /** What comes next in the plan, or empty. */
  next: string;
};

const MONTHS =
  "January February March April May June July August September October November December".split(
    " ",
  );

/** Such as "28 December". */
export function longDay(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return `${day} ${MONTHS[(month ?? 1) - 1]}`;
}

const working = ({ sets }: DoneExercise) => sets.filter(({ warmup }) => !warmup);

/** "3 × 40 kg" when the sets were the same, and else the most of them. */
function setsSaid(key: string, sets: DoneSet[]): string {
  const same = (values: number[]) => values.every((value) => value === values[0]);
  const said = (values: number[], unit: string, help = false) => {
    if (same(values))
      return `${sets.length} × ${values[0]} ${unit === "reps" && values[0] === 1 ? "rep" : unit}`;
    // Help of 0 is a number that nobody put in
    const most = help ? Math.min(...values.filter((value) => value > 0)) : Math.max(...values);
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

export function summaryOf(
  record: WorkoutRecord,
  next: string,
  pace: number | null = null,
): SavedSummary {
  const { id, sport, name, date, startedAt, finishedAt } = record;
  const done = record.exercises.filter((exercise) => working(exercise).length > 0);
  const minutes = Math.max(1, Math.round((Date.parse(finishedAt) - Date.parse(startedAt)) / 60000));
  const summary: SavedSummary = {
    ...{ sessionId: id, sport, name, next },
    date: longDay(date),
    big: { value: 0, unit: "" },
    facts: [{ label: "Time", value: `${minutes} min` }],
    parts: [],
  };

  if (sport !== "lift") {
    const parts = done.map(({ key }) => poolPartOf(key)).filter((part) => part !== null);
    summary.parts = [...new Set(parts)];
    // With parts by time it is the estimate of Finish
    const counted = done.flatMap(working).reduce((sum, set) => sum + (set.meters ?? 0), 0);
    const estimate = metersSwum(swimParts(done), pace);
    const { isAbout } = estimate;
    const meters = isAbout ? estimate.meters : counted;
    const count = summary.parts.length;
    summary.big = meters
      ? { value: meters, unit: "m swum", ...(isAbout && { isAbout }) }
      : { value: count, unit: count === 1 ? "part done" : "parts done" };
    if (record.kcal) summary.facts.push({ label: "Calories", value: kcalText(record.kcal) });
    return summary;
  }

  const sets = done.reduce((sum, exercise) => sum + working(exercise).length, 0);
  const kg = workoutKg(done);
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
  return summary;
}

export type Worked = Partial<Record<Muscle, "main" | "helping">>;

/** A muscle with half as many sets as the most trained one, or more, is a main one. */
export function worked(exercises: { muscles: ExerciseMuscles | null; sets: number }[]): Worked {
  return workedBy(setsPerMuscle(exercises));
}

/** As `worked`, from an amount for each muscle, such as the minutes of cardio. */
export function workedBy(amounts: Partial<Record<Muscle, number>>): Worked {
  const total = Object.entries(amounts);
  const top = Math.max(...total.map(([, sets]) => sets));
  return Object.fromEntries(
    total.map(([muscle, amount]) => [muscle, amount >= top / 2 ? "main" : "helping"]),
  );
}

/** As `workedBy`, without the muscles that Progress calls Nothing for so few minutes. */
export function workedInMinutes(minutes: Partial<Record<Muscle, number>>): Worked {
  return workedBy(Object.fromEntries(Object.entries(minutes).filter(([, m]) => ofMinutes(m) > 0)));
}

/** A swim has its muscles from its parts, by their minutes, as on Progress. */
export function workedInSwim(parts: PoolPart[]): Worked {
  return workedInMinutes(poolMinutes(parts, steadyPace(null)));
}

/** Of the working sets of a saved workout. */
export async function workedIn(
  { sport, exercises }: WorkoutRecord,
  muscles: (key: string) => Promise<ExerciseMuscles | null>,
): Promise<Worked> {
  if (sport !== "lift") return workedInSwim(swimParts(exercises));
  return worked(
    await Promise.all(
      exercises
        .filter((done) => working(done).length > 0)
        .map(async (done) => ({
          muscles: await muscles(done.key),
          sets: working(done).length,
        })),
    ),
  );
}
