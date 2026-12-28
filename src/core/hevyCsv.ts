/** The CSV that Hevy writes with Export Workouts, as workouts, or one sentence about what's wrong. */

export type HevySet = {
  type: string;
  kg: number;
  reps: number | null;
  seconds: number | null;
  meters: number | null;
  rpe: number | null;
};
export type HevyExercise = { name: string; superset: number | null; sets: HevySet[] };
export type HevyWorkout = { title: string; start: Date; end: Date; exercises: HevyExercise[] };
export type HevyRead = { workouts: HevyWorkout[] } | { problem: string };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const KG_PER_POUND = 0.45359237;
const METERS_PER_MILE = 1609.344;

class Problem extends Error {}

/** Each line with the number where it begins. Quotes can hold commas, quotes and line breaks. */
function linesOf(text: string): { at: number; cells: string[] }[] {
  const lines: { at: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = "";
  let inQuotes = false;
  let line = 1;
  let at = 1;
  const end = () => {
    cells.push(cell);
    if (cells.length > 1 || cell !== "") lines.push({ at, cells });
    cells = [];
    cell = "";
  };
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i]!;
    if (c === "\n") line += 1;
    if (inQuotes) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[(i += 1)];
      else inQuotes = false;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") {
      cells.push(cell);
      cell = "";
    } else if (c === "\n") {
      end();
      at = line;
    } else if (c !== "\r") cell += c;
  }
  if (inQuotes) throw new Problem("This file is cut off. Export it from Hevy again.");
  end();
  return lines;
}

const notExport = () => new Problem("This isn’t a workout export from Hevy.");

const unreadable = (line: number) =>
  new Problem(`Line ${line} can’t be read. Export from Hevy again.`);

/** `27 Dec 2026, 10:05`, in the time of the phone. */
function timeOf(text: string, line: number): Date {
  const parts = /^(\d{1,2}) ([^\s\d,]+),? (\d{4}), (\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!parts) throw unreadable(line);
  const [, day, name, year, hour, minute] = parts;
  const month = MONTHS.indexOf(name!);
  if (month < 0) {
    throw new Problem("The dates aren’t in English. Set Hevy to English and export again.");
  }
  const time = new Date(+year!, month, +day!, +hour!, +minute!);
  if (time.getDate() !== +day! || +hour! > 23 || +minute! > 59) throw unreadable(line);
  return time;
}

function read(text: string): HevyWorkout[] {
  const file = text.replace(/^\uFEFF/, "");
  // Before the quotes are read, or a picture with one quote would be a file that is cut off
  if (file.trim() && !file.split("\n", 1)[0]!.includes("exercise_title")) throw notExport();
  const [head, ...rows] = linesOf(file);
  if (!head) throw new Problem("This file is empty.");
  const column = new Map(head.cells.map((name, i) => [name.trim(), i]));
  if (!["title", "start_time", "exercise_title", "set_index", "reps"].every((n) => column.has(n))) {
    throw notExport();
  }
  if (!rows.length) throw new Problem("This file has no workouts.");

  const workouts = new Map<string, HevyWorkout>();
  const supersets = new Map<HevyWorkout, string[]>();
  for (const { at, cells } of rows) {
    if (cells.length !== head.cells.length) throw unreadable(at);
    const value = (name: string) => cells[column.get(name) ?? -1] ?? "";
    const number = (name: string): number | null => {
      const written = value(name).trim();
      if (!written) return null;
      const n = Number(written);
      if (!Number.isFinite(n) || n < 0) throw unreadable(at);
      return n;
    };
    const title = value("title").trim() || "Workout";
    const startText = value("start_time");
    const key = `${startText}\n${title}`;
    let workout = workouts.get(key);
    if (!workout) {
      const start = timeOf(startText, at);
      const end = value("end_time") ? timeOf(value("end_time"), at) : start;
      workout = { title, start, end, exercises: [] };
      workouts.set(key, workout);
      supersets.set(workout, []);
    }
    const name = value("exercise_title").trim();
    if (!name) throw unreadable(at);
    const id = value("superset_id").trim();
    const known = supersets.get(workout)!;
    if (id && !known.includes(id)) known.push(id);
    const superset = id ? known.indexOf(id) + 1 : null;
    let exercise = workout.exercises.at(-1);
    // The same exercise once more starts its sets at 0 again
    if (!exercise || exercise.name !== name || number("set_index") === 0) {
      exercise = { name, superset, sets: [] };
      workout.exercises.push(exercise);
    }
    const pounds = number("weight_lbs");
    const miles = number("distance_miles");
    const km = number("distance_km");
    const reps = number("reps");
    const seconds = number("duration_seconds");
    exercise.sets.push({
      type: value("set_type") || "normal",
      kg:
        pounds === null
          ? (number("weight_kg") ?? 0)
          : Math.round(pounds * KG_PER_POUND * 100) / 100,
      reps: reps === null ? null : Math.round(reps),
      seconds: seconds === null ? null : Math.round(seconds),
      meters:
        miles !== null
          ? Math.round(miles * METERS_PER_MILE * 100) / 100
          : km === null
            ? null
            : Math.round(km * 100_000) / 100,
      rpe: number("rpe"),
    });
  }
  return [...workouts.values()];
}

export function readHevy(text: string): HevyRead {
  try {
    return { workouts: read(text) };
  } catch (error) {
    if (error instanceof Problem) return { problem: error.message };
    throw error;
  }
}
