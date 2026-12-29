import { rowsNow } from "../core/allowed";
import { momentOf } from "../core/body";
import { fitToLevel, type SwimLevel } from "../core/poolParts";
import { inPlace, type Place } from "../core/poolPlace";
import { changedRows, lastRows, putBack, storedRows } from "../core/poolRows";
import { waitText } from "../core/poolReady";
import type { PoolPart } from "../core/poolTypes";
import { isPool, type PoolRoutine, type Routine } from "../core/routineTypes";
import { cardsOf, corrected, type SwimCard, ticked } from "../core/swimCards";
import { type SwimPlan, swimNow, swum } from "../core/swimNow";
import { swimBack } from "../core/swimBreak";
import { nextAmounts } from "../core/swimNext";
import type { WorkoutRecord } from "../core/workoutTypes";
import { newUuid } from "../newUuid";
import type { BodyServices } from "./bodyTypes";
import { swimFinisher } from "./finishSwim";
import { type Draft, liveRoutines } from "./liveRoutines";
import { liveWorkout } from "./liveWorkout";
import type { Change, LocalStore } from "./store/storeTypes";
import type { SwimServices, SwimSettings } from "./swimsTypes";
import type { Running, StartResult, WorkoutServices } from "./workoutTypes";

const START: SwimSettings = {
  on: true,
  level: null,
  pace: null,
  poolMeters: 25,
  noBallOn: null,
  atTeamOn: null,
};

const MOST_SECONDS = 600 * 60;

/** Without a level nobody has said yet how far they swim. */
const SHORTEST: SwimLevel = 25;

/** What the settings and the body say on a day. */
export function swimmerFrom(
  settings: () => Promise<SwimSettings>,
  bodies: Pick<BodyServices, "read">,
  store: Pick<LocalStore, "list">,
): Pick<SwimServices, "swimmer" | "show"> {
  const swimmer: SwimServices["swimmer"] = async (today) => {
    const [body, { level, pace, poolMeters }, log] = await Promise.all([
      ...([bodies.read(today), settings()] as const),
      store.list<WorkoutRecord>("workout"),
    ]);
    const comeback = null;
    const rows = rowsNow(comeback, [], body);
    const back = swimBack(log, today);
    const known = { body, comeback, rows, level: level ?? SHORTEST, pace, poolMeters };
    const { next } = nextAmounts(log, today, known.level, poolMeters);
    const offered = Object.keys(next).length ? { ...known, next } : known;
    return back ? { ...offered, back } : offered;
  };
  return {
    swimmer,
    show: async (plan, today) => {
      const [state, { noBallOn }] = await Promise.all([swimmer(today), settings()]);
      return swimNow({ ...plan, noBall: noBallOn === today, easy: false, done: {} }, state);
    },
  };
}

/** The swim that is going on, which is the running workout with a `pool`. */
export function runningSwim(
  settings: () => Promise<SwimSettings>,
  bodies: Pick<BodyServices, "read">,
  workout: WorkoutServices,
  store: LocalStore,
): Pick<
  SwimServices,
  | "start"
  | "startEmpty"
  | "addPart"
  | "changePart"
  | "correctPart"
  | "changeRows"
  | "setTime"
  | "lastRows"
  | "removePart"
  | "running"
  | "tick"
  | "notHere"
  | "keep"
  | "takeBack"
  | "finish"
  | "preview"
> {
  const { swimmer } = swimmerFrom(settings, bodies, store);
  const finisher = swimFinisher(store, swimmer, async () => (await settings()).noBallOn);
  /** One change after another, because each one starts from the rows that the one before left. */
  let last: Promise<unknown> = Promise.resolve();
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const run = last.then(work);
    last = run.catch(() => {});
    return run;
  }

  async function look(plan: SwimPlan, today: string): Promise<SwimCard[]> {
    const [state, { noBallOn }] = await Promise.all([swimmer(today), settings()]);
    return cardsOf({ ...plan, noBall: noBallOn === today }, state);
  }

  /**
   * Changes the plan of the swim with this id, and nothing when it has ended. A time that was said at
   * Finish goes in the same write, because the person has swum on and the clock is right again.
   */
  const change = (id: string, f: (plan: SwimPlan) => SwimPlan) =>
    workout.change((r) => {
      if (r.session.id !== id || !r.pool) return r;
      const pool = f(r.pool);
      if (JSON.stringify(pool) === JSON.stringify(r.pool)) return r;
      if (!r.atFinish) return { ...r, pool };
      const { minutes: _, ...atFinish } = r.atFinish;
      return { ...r, pool, atFinish };
    });

  const nothing = { undo: async () => {} };

  /** Runs `work` with the running swim, or does nothing without one. */
  const withSwim = <T>(none: T, work: (r: Running, plan: SwimPlan) => Promise<T>): Promise<T> =>
    inTurn(async () => {
      const r = workout.running();
      return r?.pool ? work(r, r.pool) : none;
    });

  const begin = (
    routine: PoolRoutine,
    routineId: string | null,
    plan: SwimPlan,
  ): Promise<StartResult> =>
    workout.begin({
      session: {
        ...{ id: newUuid(), name: routine.name, startedAt: new Date().toISOString() },
        ...{ exercises: [], rest: null },
      },
      routineId,
      sport: routine.sport,
      asPlanned: [],
      day: { routine, items: [], changes: [], targets: {} },
      states: {},
      planned: {},
      hurt: [],
      pool: plan,
    });
  const newPlan = (parts: PoolPart[], place: Place, easy: boolean): SwimPlan => ({
    ...{ parts, place, noBall: false, easy },
    ...{ noCornerFrom: null, asPlanned: [], accepted: {}, done: {} },
  });

  return {
    startEmpty: async () => {
      await workout.resume();
      const other = workout.running();
      if (other) return { state: "running", name: other.session.name };
      const routine: PoolRoutine = {
        ...{ id: newUuid(), name: "Pool", folder: null },
        ...{ sport: "swim", place: "team", parts: [] },
      };
      return begin(routine, null, newPlan([], "team", false));
    },
    addPart: (part) =>
      withSwim(undefined, async ({ session }) => {
        const added = structuredClone(part);
        await change(session.id, (now) => ({ ...now, parts: [...now.parts, added] }));
      }),
    changePart: (index, next) =>
      withSwim(undefined, async ({ session }, plan) => {
        if (plan.done[index] || !plan.parts[index]) return;
        await change(session.id, (now) => {
          // What was swum before was another part, and a yes was for it
          const { [index]: _, ...most } = now.most ?? {};
          const { [index]: __, ...accepted } = now.accepted;
          const parts = now.parts.map((part, i) => (i === index ? next(part) : part));
          const unbroken = now.unbroken?.filter((i) => i !== index);
          return { ...now, parts, most, accepted, ...(unbroken && { unbroken }) };
        });
      }),
    correctPart: (index, next, today) =>
      withSwim(undefined, async ({ session }, plan) => {
        const { poolMeters, level } = await swimmer(today);
        const cards = await look(plan, today);
        const form = (part: PoolPart) => inPlace(part, plan.place, poolMeters, level);
        await change(session.id, (now) => corrected(now, cards, index, next, form));
      }),
    changeRows: (index, what, today) =>
      withSwim(nothing, async ({ session }, plan) => {
        const cards = await look(plan, today);
        const card = cards[index];
        const rows = card && changedRows(plan, card, index, what);
        if (!card || !rows) return nothing;
        const sets = (now: SwimPlan) => ({ ...now, sets: { ...now.sets, [index]: rows } });
        const count = rows.rows.filter((row) => row.done).length;
        await change(session.id, (now) => {
          const next = sets(now);
          if (count === card.ticked) return next;
          // The count goes on as with a tick of the part, and the rows stay as they are
          const { sets: _, ...without } = next;
          const free = { ...card, free: card.free || count <= card.rows.length };
          const all = cards.map((other, i) => (i === index ? free : other));
          all[index] = { ...free, of: Math.max(free.of, count) };
          return { ...ticked(without, all, index, count), sets: next.sets };
        });
        /** The rows and the count of this part as they were. */
        const back = (now: SwimPlan): SwimPlan => {
          const { [index]: mine, ...sets } = now.sets ?? {};
          const { [index]: ticks, ...done } = now.done;
          const [old, was] = [plan.sets?.[index], plan.done[index]];
          if (what.kind === "remove" && mine && JSON.stringify(mine) !== JSON.stringify(rows)) {
            // Something was ticked or changed since, and only the row comes back
            const row = card.rows.find((each) => each.at === what.at);
            const removed = storedRows(plan, card, index)[what.at]!;
            const all = putBack(mine, removed, what.at);
            const repeats = all.rows.filter((each) => each.done).length;
            const from = ticks ?? (row?.done ? was : undefined);
            return {
              ...now,
              sets: { ...sets, [index]: all },
              done: from && repeats ? { ...done, [index]: { ...from, repeats } } : done,
            };
          }
          return {
            ...now,
            sets: old ? { ...sets, [index]: old } : sets,
            done: was ? { ...done, [index]: was } : done,
          };
        };
        return { undo: () => inTurn(() => change(session.id, back).then(() => {})) };
      }),
    setTime: (index, seconds) =>
      withSwim(undefined, async ({ session }) => {
        await change(session.id, (now) => {
          const { [index]: _, ...times } = now.times ?? {};
          // As long as Finish can say
          const most = Math.min(seconds ?? 0, MOST_SECONDS);
          return { ...now, times: most ? { ...times, [index]: most } : times };
        });
      }),
    lastRows: async (before) => {
      const log = await store.list<WorkoutRecord>("workout");
      return lastRows(before ? log.filter(({ finishedAt }) => finishedAt < before) : log);
    },
    removePart: (index) =>
      withSwim(nothing, async ({ session }, plan) => {
        if (plan.done[index] || !plan.parts[index]) return nothing;
        const removed = (now: SwimPlan) => now.removed?.filter((i) => i !== index) ?? [];
        await change(session.id, (now) => ({ ...now, removed: [...removed(now), index] }));
        const undo = () => change(session.id, (now) => ({ ...now, removed: removed(now) }));
        return { undo: () => inTurn(undo) };
      }),
    preview: (answers, today) => workout.previewWhy(structuredClone(answers), today, finisher),
    finish: (answers, today) => {
      const a = structuredClone(answers);
      // After the ticks that are still waiting
      return inTurn(async () => {
        const r = workout.running();
        if (r && !r.pool) throw new Error("The running workout is not a swim");
        return workout.finish(a, today, finisher);
      });
    },
    // Until the join: r2-running owns the real one
    start: async (given, today, easy) => {
      // As it is now, because the caller may go on changing it
      const routine = structuredClone(given);
      if (!isPool(routine)) throw new Error("A swim needs a routine for swimming or water polo");
      await workout.resume();
      const other = workout.running();
      if (other) return { state: "running", name: other.session.name };
      // The easy parts alone are free for everybody
      const { body, comeback } = await swimmer(today);
      if (!easy && waitText(routine, body, comeback)) return { state: "left-out", items: [] };
      const plan: SwimPlan = {
        ...newPlan(routine.parts, routine.place ?? "team", easy),
        ...(routine.rows && { sets: routine.rows }),
      };
      if (swum(await look(plan, today)).length === 0) return { state: "left-out", items: [] };
      const saved = await store.get("routine", routine.id);
      return begin(routine, saved ? routine.id : null, plan);
    },
    running: async (today) => {
      const plan = workout.running()?.pool;
      return plan ? look(plan, today) : null;
    },
    tick: (index, repeats, today) =>
      withSwim(undefined, async ({ session }, plan) => {
        const cards = await look(plan, today);
        const count = typeof repeats === "number" ? repeats : repeats(cards[index]?.ticked ?? 0);
        await change(session.id, (now) => ticked(now, cards, index, count));
      }),
    notHere: (index) =>
      withSwim(nothing, async ({ session }, plan) => {
        const before = plan.noCornerFrom;
        const from = before === null ? index : Math.min(before, index);
        // What was kept in the corner from here on can't be done either
        const dropped = plan.asPlanned.filter((i) => i >= index);
        await change(session.id, (now) => ({
          ...now,
          noCornerFrom: from,
          asPlanned: now.asPlanned.filter((i) => i < index),
        }));
        const undo = () =>
          change(session.id, (now) =>
            now.noCornerFrom === from
              ? { ...now, noCornerFrom: before, asPlanned: [...now.asPlanned, ...dropped] }
              : now,
          );
        return { undo: () => inTurn(undo) };
      }),
    keep: (index) =>
      withSwim(nothing, async ({ session }, plan) => {
        const card = (await look(plan, momentOf(new Date()).day))[index];
        // A finished card takes no choice
        if (!card || card.ticked > 0) return nothing;
        let undo: (now: SwimPlan) => SwimPlan;
        if (card.lacks.length > 0 && !plan.asPlanned.includes(index)) {
          await change(session.id, (now) => ({ ...now, asPlanned: [...now.asPlanned, index] }));
          undo = (now) => ({ ...now, asPlanned: now.asPlanned.filter((i) => i !== index) });
        } else if (card.ask) {
          const before = plan.accepted[index];
          await change(session.id, (now) => ({
            ...now,
            accepted: { ...now.accepted, [index]: card.loads },
          }));
          undo = (now) => {
            const { [index]: _, ...others } = now.accepted;
            return { ...now, accepted: before ? { ...others, [index]: before } : others };
          };
        } else if (card.eased) {
          await change(session.id, (now) => ({
            ...now,
            unbroken: [...(now.unbroken ?? []), index],
          }));
          undo = (now) => ({ ...now, unbroken: now.unbroken?.filter((i) => i !== index) });
        } else return nothing;
        return { undo: () => inTurn(() => change(session.id, undo)) };
      }),
    takeBack: (index) =>
      withSwim(undefined, async ({ session }) => {
        await change(session.id, (now) => {
          const { [index]: _, ...accepted } = now.accepted;
          return { ...now, accepted };
        });
      }),
  };
}

export function liveSwims(
  store: LocalStore,
  bodies: BodyServices,
  workout: WorkoutServices = liveWorkout(store, bodies),
): SwimServices {
  const routines = liveRoutines(store);
  /** One write after another, so that two changes don't undo each other. */
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = (work: () => Promise<void>) => {
    const run = last.then(work);
    last = run.catch(() => {});
    return run;
  };
  const settings = async () => ({
    ...START,
    ...(await store.get<Partial<SwimSettings>>("setting", "swim")),
    // No screen switches swimming off, so an "off" that an earlier build wrote down doesn't count
    on: START.on,
  });
  const pool = async () => {
    const [saved, drafts] = await Promise.all([routines.list(), routines.drafts()]);
    return { saved: saved.filter(isPool), drafts: drafts.filter(isPool) };
  };
  return {
    settings,
    ...swimmerFrom(settings, bodies, store),
    ...runningSwim(settings, bodies, workout, store),
    set: (next) =>
      inTurn(async () => {
        const value = { ...(await settings()), ...next };
        await store.write([{ kind: "setting", id: "swim", value }]);
      }),
    hasPoolRoutines: async () => {
      const { saved, drafts } = await pool();
      return saved.length + drafts.length > 0;
    },
    shortenRoutines: (level) =>
      inTurn(async () => {
        const fit = (routine: PoolRoutine) => ({
          ...routine,
          parts: routine.parts.map((part) => fitToLevel(part, level)),
        });
        const shorter = async (): Promise<Change[]> => {
          const { saved, drafts } = await pool();
          const changes = [
            ...saved.map(async ({ id }): Promise<Change[]> => {
              const row = await store.row("routine", id);
              const routine = row?.value as Routine | null | undefined;
              if (!row || !isPool(routine)) return [];
              return [{ kind: "routine", id, value: fit(routine), ifChange: row.change }];
            }),
            ...drafts.map(async ({ id }): Promise<Change[]> => {
              const row = await store.row("draft", id);
              const draft = row?.value as Draft | null | undefined;
              if (!row || !draft || !isPool(draft.routine)) return [];
              const value = { ...draft, routine: fit(draft.routine) };
              return [{ kind: "draft", id, value, ifChange: row.change }];
            }),
          ];
          return (await Promise.all(changes)).flat();
        };
        // All in one write, so a kill loses no draft. Again when a routine has changed by then.
        while (!(await store.write(await shorter())));
      }),
  };
}
