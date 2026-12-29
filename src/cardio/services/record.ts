/** Days, records of an older version, and the numbers that are worked out from a record. */
import { calories, type CardioEntry, type Me } from "../core";
import { isRun } from "./free";
import { total } from "./time";
import type { Record_, Said, SavedCardio, You } from "./types";

export const dayNumber = (day: string): number => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

/** A person who was asked nothing: a knob, so the bike is in words, and no ramp. */
const ME: Me = {
  easy: 3.6,
  steady: 4.5,
  easyrun: 7,
  levels: 20,
  S: 5,
  ramp: false,
  knob: true,
  spm: 120,
  E: null,
};

/** Only what is known now is read. What an older version asked about is left behind. */
export const youOf = (stored: Partial<You> | null): You => ({
  settings: { coach: "min", pausePodcast: false, ...stored?.settings },
  me: { ...ME, ...stored?.me },
  len: stored?.len ?? {},
  opened: Array.isArray(stored?.opened) ? stored.opened : [],
  asDone: stored?.asDone ?? {},
  plan: stored?.plan ?? null,
  warning: stored?.warning ?? null,
  doctor: stored?.doctor ?? null,
  lost: Array.isArray(stored?.lost) ? stored.lost : [],
});

/**
 * The places that hurt, as said on Finish. A named one comes before "Something else", which is "" and
 * may have none. It is kept as "other", so that Save never waits.
 */
export const saidPlaces = (said: Pick<Said, "answer"> | undefined): string[] => [
  ...new Set(
    Object.entries(said?.answer?.chosen ?? {})
      .sort(([x], [y]) => y.length - x.length)
      .map(([, area]) => area ?? "other"),
  ),
];

const stepsIn = (value: unknown): CardioEntry["steps"] | null =>
  Array.isArray(value) ? value.filter((s) => Number.isFinite(s?.sec)) : null;

/** A record that lacks a field of a newer version gets what it means to lack it. */
export function entryOf(stored: Record_): Record_ {
  const day = Number.isFinite(stored.day) ? stored.day : null;
  const date = Number.isFinite(dayNumber(stored.date))
    ? stored.date
    : new Date((day ?? 0) * 86_400_000).toISOString().slice(0, 10);
  const startedAt =
    typeof stored.startedAt === "string" ? stored.startedAt : `${date}T12:00:00.000Z`;
  const read = { date, startedAt, day: day ?? dayNumber(date) };
  if (stored.kind === "timer") return { ...stored, ...read, name: stored.name ?? "Cardio" };
  const steps = stepsIn(stored.steps) ?? [];
  const done = stored.done ?? steps.reduce((a, s) => a + s.sec, 0);
  return {
    ...stored,
    ...read,
    name: stored.name ?? "Cardio",
    hill: stored.hill ?? false,
    steps,
    done,
    planned: stored.planned ?? done,
    all: stepsIn(stored.all) ?? steps,
  };
}

export const isFree = (e: Record_): e is SavedCardio => e.kind !== "timer" && !!e.free;

/** The shortest workout that the coach gives. Less on a machine says nothing about the next one. */
const COUNTS_FROM = 600;

/** Each machine of an empty workout, as a workout of its own. */
function machinesOf(e: SavedCardio): SavedCardio[] {
  const clocked = total(e.steps);
  const on = [...new Set(e.steps.map((s) => s.machine ?? e.machine))];
  return on.flatMap((machine) => {
    const steps = e.steps.filter((s) => (s.machine ?? e.machine) === machine);
    // The saved time can be a corrected one, which the steps may not know
    const done = clocked ? Math.round((total(steps) * e.done) / clocked) : 0;
    return done < COUNTS_FROM ? [] : [{ ...e, machine, steps, all: steps, done, planned: done }];
  });
}

/** Of an empty workout with a pain only the pain stays, as an entry that did no work. */
function withFree(log: Record_[], given: (e: SavedCardio) => Record_[]): Record_[] {
  return log.flatMap((e): Record_[] => {
    if (!isFree(e)) return [e];
    const { uid, date, day, startedAt, name, hurt, better, id } = e;
    const about = { uid, date, day, startedAt, name, hurt, better, id };
    return hurt ? [{ ...about, kind: "timer", sec: 0, done: 0 }] : given(e);
  });
}

/** The log that plans and suggestions read. An empty workout counts for each machine in it. */
export const forRules = (log: Record_[]): Record_[] => withFree(log, machinesOf);

/** The log that the level of a machine is read from. Nobody knows which one an empty workout had. */
export const forLevels = (log: Record_[]): Record_[] => withFree(log, () => []);

/** The steps up to `sec` seconds. Longer than planned lengthens the last one. */
export function stepsUpTo(all: CardioEntry["steps"], sec: number): CardioEntry["steps"] {
  const out: CardioEntry["steps"] = [];
  let left = Math.round(sec);
  for (const s of all) {
    const n = Math.min(s.sec, left);
    if (n <= 0) break;
    left -= n;
    out.push({ ...s, sec: n });
  }
  const last = out.at(-1);
  if (left > 0 && last) last.sec += left;
  return out;
}

/** The distance of an empty workout is of its time on foot. Parts without a speed get the rest. */
function freeScaled({ km: _, ...e }: SavedCardio, km: number): SavedCardio {
  // Nobody knows how much of it was rowed
  if (e.steps.some((s) => s.machine === "row")) return e;
  const onFoot = e.steps.filter((s) => s.machine === "tread" || s.machine === "run");
  const hours = (steps: CardioEntry["steps"]) => steps.reduce((a, s) => a + s.sec, 0) / 3600;
  const unset = onFoot.filter((s) => s.speed === undefined);
  const known = onFoot.reduce((a, s) => a + ((s.speed ?? 0) * s.sec) / 3600, 0);
  const steps = e.steps.map((s) => {
    if (!onFoot.includes(s)) return s;
    let speed = ((s.speed ?? 0) * km) / known;
    if (unset.length && km > known) speed = s.speed ?? (km - known) / hours(unset);
    else if (unset.length) speed = km / hours(onFoot);
    return { ...s, speed, run: isRun({ ...s, speed }) };
  });
  return { ...e, steps };
}

/** With a real distance every speed or split is scaled to it. */
export function scaled(e: SavedCardio): SavedCardio {
  if (!e.km) return e;
  if (e.free) return freeScaled(e, e.km);
  const planned = e.steps.reduce(
    (a, s) =>
      a +
      (e.machine === "row"
        ? s.split
          ? (s.sec / s.split) * 0.5
          : 0
        : ((s.speed ?? 0) * s.sec) / 3600),
    0,
  );
  if (!planned) return e;
  const f = e.km / planned;
  return {
    ...e,
    steps: e.steps.map((s) => ({
      ...s,
      ...(s.speed !== undefined ? { speed: s.speed * f } : {}),
      ...(s.split !== undefined ? { split: s.split / f } : {}),
    })),
  };
}

export const kcal = (e: Record_, kg?: number): number =>
  calories.cardio(e.kind === "timer" ? e : scaled(e), kg);

/** What is shown on the phone and sent to SparkyFitness. 0 under 10 kcal, which nothing shows. */
export const sentKcal = (e: Record_, kg?: number): number => calories.show(kcal(e, kg));

export const endOf = (e: Record_): string =>
  e.endedAt ?? e.finishedAt ?? new Date(Date.parse(e.startedAt) + e.done * 1000).toISOString();
