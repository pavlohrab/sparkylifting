import { MUSCLE_NAME } from "../catalog/labels";
import type { Muscle } from "../catalog/types";
import { dayBefore, daysBetween, isArea } from "../core/body";
import type { Injury, Mark, Moment } from "../core/body";
import { SORE_DAYS } from "../core/bodyState";
import { withoutInjured } from "../core/injuredDays";
import { endedMarks } from "../core/painEnd";
import type { SaidDays } from "../core/painEnd";
import { notRested } from "../core/rested";
import { firstDayAfter, trainedIn, trainingDayOf, trainingOf } from "../core/trained";
import type { MusclesOf, Training } from "../core/trained";
import type { WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import { newUuid } from "../newUuid";
import type { BodyServices } from "./bodyTypes";
import { cardioTraining, withCardio } from "./cardioTired";
import type { ExerciseServices } from "./exercisesTypes";
import type { Change, LocalStore } from "./store/storeTypes";
import { isWorkout } from "./workoutRow";

type Marks = { opened: Mark[]; closed: Mark[] };
/** The kinds of rows that are written here. */
type Entry = { mark: Mark; injury: Injury };
export type BodyStore = Pick<
  LocalStore,
  "get" | "list" | "row" | "write" | "workoutsSince" | "workoutWrites" | "unreadable"
>;

/** A workout tires a muscle for three days at most, and today is one more. */
const TIRED_DAYS = 4;

const isMoment = (value: Moment | null | undefined) =>
  !Number.isNaN(Date.parse(value?.day ?? "")) && !Number.isNaN(Date.parse(value?.at ?? ""));

function isMark(value: unknown): value is Mark {
  const mark = value as Mark | null;
  return (
    typeof mark?.id === "string" &&
    Object.hasOwn(MUSCLE_NAME, mark.muscle) &&
    (mark.kind === "sore" || mark.kind === "hurt") &&
    isMoment(mark.from) &&
    (mark.to === null || isMoment(mark.to))
  );
}

function isInjury(value: unknown): value is Injury {
  const injury = value as Injury | null;
  return (
    typeof injury?.id === "string" &&
    isArea(injury.area) &&
    [null, "left", "right"].includes(injury.side) &&
    [null, "yes", "slowly"].includes(injury.cleared) &&
    isMoment(injury.from) &&
    (injury.to === null || isMoment(injury.to))
  );
}

const IS: { [K in keyof Entry]: (value: unknown) => value is Entry[K] } = {
  mark: isMark,
  injury: isInjury,
};

/** The most careful first. */
const CLEARED: Injury["cleared"][] = [null, "slowly", "yes"];

/** Two open injuries of one side as one. */
function joined(injury: Injury, other: Injury): Injury {
  const [older] = [injury, other].sort(oldestFirst);
  const cleared = CLEARED.find((one) => one === injury.cleared || one === other.cleared) ?? null;
  return { ...injury, from: older!.from, cleared };
}

const isSide = (injury: Injury, { area, side }: Pick<Injury, "area" | "side">) =>
  injury.area === area && injury.side === side;

const oldestFirst = (a: Mark | Injury, b: Mark | Injury) =>
  Date.parse(a.from.at) - Date.parse(b.from.at);

const lasts = ({ kind, from, to }: Mark, today: string) =>
  to === null && (kind === "hurt" || daysBetween(from.day, today) < SORE_DAYS);

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const closing = (marks: Mark[], now: Moment) => marks.map((mark) => ({ ...mark, to: { ...now } }));

/** `closed` have their `to`. A soreness that no longer lasts is closed too, and starts again. */
export function withMark(
  marks: Mark[],
  muscles: Muscle[],
  kind: Mark["kind"],
  now: Moment,
  newId = newUuid,
): Marks {
  const opened: Mark[] = [];
  const closed: Mark[] = [];
  for (const muscle of new Set(muscles)) {
    const open = marks.filter((mark) => mark.muscle === muscle && mark.to === null);
    const same = open.filter((mark) => mark.kind === kind && lasts(mark, now.day));
    closed.push(
      ...closing(
        open.filter((mark) => !same.includes(mark)),
        now,
      ),
    );
    if (same.length === 0) {
      opened.push({ id: newId(), muscle, kind, from: { ...now }, to: null });
    }
  }
  return { opened, closed };
}

/** The closed ones have no `ifChange`, because a mark doesn't know the `change` of its row. */
export function markChanges({ opened, closed }: Marks): Change[] {
  return [
    ...opened.map((mark): Change => ({ kind: "mark", id: mark.id, value: mark, ifChange: 0 })),
    ...closed.map((mark): Change => ({ kind: "mark", id: mark.id, value: mark })),
  ];
}

/** The last write of each store. Two services on one share their turns. */
const lastWrites = new WeakMap<BodyStore, Promise<unknown>>();

/** What the last `read` of each store loaded. An old injury needs all workouts since then. */
const lastTrainings = new WeakMap<
  BodyStore,
  { day: string; writes: number; trainings: Training[] }
>();

/** The row with what `seenUnreadable` was told about. */
const SEEN = { kind: "setting", id: "seen-unreadable-body" } as const;

/** The row with the day of the last "Yes, still" in version 0.1.0, which was about every open pain. */
const STILL_HURTS = { kind: "setting", id: "still-hurts" } as const;

/** The row with the day on which "It hurts" was last said about the muscle. */
export const saidHurts = (muscle: Muscle) =>
  ({ kind: "setting", id: `said-hurts-${muscle}` }) as const;

/** One after another with every other write of the body, also for the marks of a workout. */
export function inBodyTurn<T>(store: BodyStore, work: () => Promise<T>): Promise<T> {
  const run = (lastWrites.get(store) ?? Promise.resolve()).then(work);
  lastWrites.set(
    store,
    run.catch(() => {}),
  );
  return run;
}

export function liveBody(
  store: BodyStore,
  exercises: Pick<ExerciseServices, "muscles">,
  newId: (kind: keyof Entry) => string = newUuid,
): BodyServices {
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => inBodyTurn(store, work);

  /** One that can't be read is left out and logged, and doesn't hide the others. */
  function readable<T>(what: string, values: unknown[], is: (value: unknown) => value is T): T[] {
    return values.filter((value): value is T => {
      if (is(value)) return true;
      addLog(`[Lifting] Could not read ${what} ${(value as { id?: unknown } | null)?.id}`, "ERROR");
      return false;
    });
  }

  const all = async <K extends keyof Entry>(kind: K): Promise<Entry[K][]> =>
    readable<Entry[K]>(kind, await store.list<unknown>(kind), IS[kind]);

  /** Null when it is deleted or can't be read. */
  async function entry<K extends keyof Entry>(kind: K, id: string) {
    const row = await store.row(kind, id);
    return row && IS[kind](row.value) ? { value: row.value, change: row.change } : null;
  }

  /** The open ones, each with the `change` of its row. */
  async function openOnes<K extends keyof Entry>(kind: K) {
    const open = (await all(kind)).filter(({ to }) => to === null);
    const rows = await Promise.all(open.map(({ id }) => entry(kind, id)));
    return rows.filter((row) => row !== null).filter(({ value }) => value.to === null);
  }

  /** False when a row changed since we read it. A write that throws may still be saved. */
  async function written(changes: Change[]): Promise<boolean> {
    const first = changes[0];
    if (!first) return true;
    try {
      return await store.write(changes);
    } catch (error) {
      // All are saved or none, so one tells.
      const row = await store.row(first.kind, first.id);
      if (row?.change === (first.ifChange ?? 0) + 1 && isSame(row.value, first.value)) return true;
      throw error;
    }
  }

  /** Leaves out a muscle that was changed later. */
  async function takeBack({ opened, closed }: Marks, today: string): Promise<void> {
    const marks = [...opened, ...closed];
    for (;;) {
      const open = await stillOpen(today);
      const changes: Change[] = [];
      for (const muscle of new Set(marks.map((mark) => mark.muscle))) {
        const own = marks.filter((mark) => mark.muscle === muscle);
        const rows = await Promise.all(own.map(({ id }) => store.row("mark", id)));
        const fits = rows.every((row, i) => row && isSame(row.value, own[i]));
        const others = open.some(
          ({ value }) => value.muscle === muscle && !own.some(({ id }) => id === value.id),
        );
        if (!fits || others) continue;
        own.forEach((mark, i) => {
          const value = opened.includes(mark) ? null : { ...mark, to: null };
          changes.push({ kind: "mark", id: mark.id, value, ifChange: rows[i]?.change });
        });
      }
      if (await written(changes)) return;
    }
  }

  const changeMarks = (make: (marks: Mark[]) => Marks, today: string) =>
    inTurn(async () => {
      for (;;) {
        const open = await stillOpen(today);
        const changed = make(open.map(({ value }) => value));
        const changes = markChanges(changed).map((one) => ({
          ...one,
          ifChange: open.find(({ value }) => value.id === one.id)?.change ?? 0,
        }));
        if (await written(changes)) return { undo: () => inTurn(() => takeBack(changed, today)) };
      }
    });

  /** Makes the changes again when one of the rows has changed since they were made. */
  async function writeFitting(make: () => Promise<Change[]>): Promise<Change[]> {
    for (;;) {
      const changes = await make();
      if (await written(changes)) return changes;
    }
  }

  /** What it writes can be taken back with `undoOf`, which gives nothing when it no longer fits. */
  const changeInjuries = (
    make: () => Promise<Change[]>,
    undoOf: (done: Change) => Promise<Change[]>,
  ) =>
    inTurn(async () => {
      const done = await writeFitting(make);
      return {
        undo: () =>
          inTurn(async () => {
            await writeFitting(async () => (await Promise.all(done.map(undoOf))).flat());
          }),
      };
    });

  /** The oldest first. */
  const workoutsSince = async (day: string): Promise<WorkoutRecord[]> =>
    readable("workout", await store.workoutsSince(day), isWorkout).sort(
      (a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt),
    );

  /** As `workoutsSince`, and from memory until a workout is written. */
  async function trainingsSince(day: string): Promise<Training[]> {
    const writes = store.workoutWrites();
    const last = lastTrainings.get(store);
    if (last?.day === day && last.writes === writes) return last.trainings;
    const trainings = (await workoutsSince(day)).map(trainingOf);
    lastTrainings.set(store, { day, writes, trainings });
    return trainings;
  }

  /** The steady pace of the swim settings, for the minutes of a swim. */
  const pace = async () =>
    (await store.get<{ pace?: number | null }>("setting", "swim"))?.pace ?? null;

  async function musclesIn(workouts: { exercises: { key: string }[] }[]): Promise<MusclesOf> {
    const keys = new Set(workouts.flatMap((workout) => workout.exercises.map(({ key }) => key)));
    const known = [...keys].map(async (key) => {
      const muscles = await exercises.muscles(key);
      // An own exercise can be broken too
      const fits = Array.isArray(muscles?.main) && Array.isArray(muscles.helping);
      return [key, fits ? muscles : null] as const;
    });
    return new Map(await Promise.all(known));
  }

  /** One name for each mark and injury that can't be read. It changes with the row. */
  async function unreadable(): Promise<string[]> {
    // A link that can't be read leaves the row itself as it is
    const lost = (await store.unreadable(["mark", "injury"])).filter(({ link }) => link === null);
    const [marks, injuries] = await Promise.all([
      store.list<unknown>("mark"),
      store.list<unknown>("injury"),
    ]);
    return [
      ...lost.map(({ kind, id, change }) => `${kind} ${id} ${change}`),
      ...marks.filter((value) => !isMark(value)).map((value) => `mark ${JSON.stringify(value)}`),
      ...injuries
        .filter((value) => !isInjury(value))
        .map((value) => `injury ${JSON.stringify(value)}`),
    ];
  }

  const firstOf = (today: string, days: number) => dayBefore(today, days - 1);

  /** The open marks of pains that are over by now, and the workouts since `since` or them. */
  async function followPains(marks: Mark[], since: string, today: string) {
    const pains = marks.filter(({ kind, to }) => kind === "hurt" && to === null);
    const first = [since, ...pains.map(({ from }) => from.day)].sort()[0]!;
    const workouts = await trainingsSince(first);
    const muscles = await musclesIn(workouts);
    const said: SaidDays = {};
    const still = pains.length && (await store.get<unknown>(STILL_HURTS.kind, STILL_HURTS.id));
    for (const { muscle } of pains) {
      const day = await store.get<unknown>("setting", saidHurts(muscle).id);
      const last = [day, still]
        .filter((one) => typeof one === "string")
        .sort()
        .at(-1);
      if (last) said[muscle] = last;
    }
    // Without a pain no cardio workout has to be read
    const cardio = cardioTraining(pains.length ? await store.list("cardio") : []);
    const ended = endedMarks(
      pains,
      [...workouts, ...cardio.workouts],
      new Map([...muscles, ...cardio.muscles]),
      said,
      today,
    );
    return { workouts, muscles, ended };
  }

  /** The open marks as `openOnes`, without the pains that are over. */
  async function stillOpen(today: string) {
    const open = await openOnes("mark");
    // Without a pain no workout has to be read
    if (!open.some(({ value }) => value.kind === "hurt")) return open;
    const { ended } = await followPains(
      open.map(({ value }) => value),
      today,
      today,
    );
    return open.filter(({ value }) => !ended.some(({ id }) => id === value.id));
  }

  return {
    on: (other) => liveBody(other, exercises, newId),
    lostWorkouts: async (today) => {
      // Without its text nobody knows the day of a workout, so an old one counts too
      const lost = await store.unreadable(["workout"]);
      if (lost.some(({ link }) => link === null)) return true;
      const recent = await store.workoutsSince(firstOf(today, TIRED_DAYS));
      return recent.some((value) => !isWorkout(value));
    },
    read: async (today) => {
      const stored = (await all("mark")).sort(oldestFirst);
      const injuries = (await all("injury")).sort(oldestFirst);
      const closed = [...stored, ...injuries].filter(({ to }) => to !== null);
      const tiredFrom = firstOf(today, TIRED_DAYS);
      const healedFrom = firstDayAfter(closed) ?? tiredFrom;
      const since = healedFrom < tiredFrom ? healedFrom : tiredFrom;
      const { workouts, muscles, ended } = await followPains(stored, since, today);
      const marks = stored.map((mark) => ended.find(({ id }) => id === mark.id) ?? mark);
      const over = [...marks, ...injuries].filter(({ to }) => to !== null).sort(oldestFirst);
      const swimPace = await pace();
      const days = workouts
        .filter(({ date }) => date >= tiredFrom)
        .map((workout) => trainingDayOf(workout, muscles, swimPace));
      return {
        marks: marks.filter((mark) => lasts(mark, today)),
        injuries: injuries.filter(({ to }) => to === null),
        over,
        tired: withCardio(notRested(days.reverse(), today), await store.list("cardio"), today),
        ...trainedIn(workouts, muscles),
      };
    },
    mark: (muscles, kind, now) => {
      // As they are now, because the caller may go on changing them
      const [of, at] = structuredClone([muscles, now] as const);
      return changeMarks((marks) => withMark(marks, of, kind, at, () => newId("mark")), at.day);
    },
    unmark: (muscles, now) => {
      const [of, at] = structuredClone([muscles, now] as const);
      return changeMarks(
        (marks) => ({
          opened: [],
          closed: closing(
            marks.filter(({ muscle }) => of.includes(muscle)),
            at,
          ),
        }),
        at.day,
      );
    },
    addInjury: ({ area, side, cleared, from }) => {
      const injury: Injury = {
        id: newId("injury"),
        area,
        side,
        cleared,
        from: { ...from },
        to: null,
      };
      return changeInjuries(
        async () => {
          const open = await openOnes("injury");
          if (open.some(({ value }) => isSide(value, injury))) return [];
          return [{ kind: "injury", id: injury.id, value: injury, ifChange: 0 }];
        },
        async ({ id, value }) => {
          // One that was corrected or healed since then stays
          const row = await entry("injury", id);
          if (!row || row.change !== 1 || !isSame(row.value, value)) return [];
          return [{ kind: "injury", id, value: null, ifChange: row.change }];
        },
      );
    },
    updateInjury: (id, { side, cleared }) =>
      inTurn(async () => {
        await writeFitting(async () => {
          const row = await entry("injury", id);
          if (!row) throw new Error(`Injury ${id} is not there`);
          const value: Injury = {
            ...row.value,
            side: side === undefined ? row.value.side : side,
            cleared: cleared === undefined ? row.value.cleared : cleared,
          };
          if (isSame(value, row.value)) return [];
          const open = value.to === null ? await openOnes("injury") : [];
          const others = open.filter((one) => one.value.id !== id && isSide(one.value, value));
          const all = others.reduce((sum, other) => joined(sum, other.value), value);
          // An answer that was given just now counts
          const one = cleared === undefined ? all : { ...all, cleared };
          return [
            { kind: "injury", id, value: one, ifChange: row.change },
            ...others.map((other): Change => ({
              kind: "injury",
              id: other.value.id,
              value: null,
              ifChange: other.change,
            })),
          ];
        });
      }),
    healed: (area, side, now) => {
      const to = { ...now };
      return changeInjuries(
        async () =>
          (await openOnes("injury"))
            .filter(({ value }) => isSide(value, { area, side }))
            .map(({ value, change }) => ({
              kind: "injury",
              id: value.id,
              value: { ...value, to },
              ifChange: change,
            })),
        async ({ id }) => {
          const row = await entry("injury", id);
          if (!row || !isSame(row.value.to, to)) return [];
          const open = await openOnes("injury");
          if (open.some(({ value }) => isSide(value, row.value))) return [];
          return [{ kind: "injury", id, value: { ...row.value, to: null }, ifChange: row.change }];
        },
      );
    },
    lastSaid: async (muscle) => {
      const { kind, id } = saidHurts(muscle);
      const day = await store.get<unknown>(kind, id);
      return typeof day === "string" ? day : null;
    },
    forTargets: async (workouts) => {
      const imported = workouts.filter(({ from }) => from === "hevy");
      const injuries = imported.length > 0 ? await all("injury") : [];
      if (injuries.length === 0) return workouts;
      return withoutInjured(workouts, injuries, await musclesIn(imported));
    },
    trainingDays: async (today, days) => {
      const workouts = await workoutsSince(firstOf(today, days));
      const muscles = await musclesIn(workouts);
      const swimPace = await pace();
      return workouts.map((workout) => trainingDayOf(workout, muscles, swimPace)).reverse();
    },
    unreadable: async () => {
      const seen = await store.get<unknown>(SEEN.kind, SEEN.id);
      const names = await unreadable();
      return names.filter((name) => !(Array.isArray(seen) && seen.includes(name))).length;
    },
    seenUnreadable: () =>
      inTurn(async () => {
        await store.write([{ ...SEEN, value: await unreadable() }]);
      }),
  };
}
