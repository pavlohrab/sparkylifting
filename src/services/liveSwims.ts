import { rowsNow } from "../core/allowed";
import { momentOf } from "../core/body";
import { fitToLevel, type SwimLevel } from "../core/poolParts";
import type { PoolPart } from "../core/poolTypes";
import { isPool, type PoolRoutine, type Routine } from "../core/routineTypes";
import { type SwimPlan, type Swimmer, type SwimRow, swimNow, swum } from "../core/swimNow";
import { newUuid } from "../newUuid";
import type { BodyServices } from "./bodyTypes";
import { type Draft, liveRoutines } from "./liveRoutines";
import { liveWorkout } from "./liveWorkout";
import type { Change, LocalStore } from "./store/storeTypes";
import type { SwimCard, SwimServices, SwimSettings } from "./swimsTypes";
import type { Running, WorkoutServices } from "./workoutTypes";

const START: SwimSettings = {
  on: false,
  level: null,
  pace: null,
  poolMeters: 25,
  noBallOn: null,
  atTeamOn: null,
};

/** Without a level nobody has said yet how far they swim. */
const SHORTEST: SwimLevel = 25;

/** What the settings and the body say on a day. */
export function swimmerFrom(
  settings: () => Promise<SwimSettings>,
  bodies: Pick<BodyServices, "read">,
): Pick<SwimServices, "swimmer" | "show"> {
  const swimmer: SwimServices["swimmer"] = async (today) => {
    const [body, { level, pace, poolMeters }] = await Promise.all([bodies.read(today), settings()]);
    const comeback = null;
    const rows = rowsNow(comeback, [], body);
    return { body, comeback, rows, level: level ?? SHORTEST, pace, poolMeters };
  };
  return {
    swimmer,
    show: async (plan, today) => {
      const [state, { noBallOn }] = await Promise.all([swimmer(today), settings()]);
      return swimNow({ ...plan, noBall: noBallOn === today, easy: false, done: {} }, state);
    },
  };
}

type Done = SwimPlan["done"];

const isSameForm = (a: PoolPart, b: PoolPart) =>
  a.part === b.part &&
  a.step === b.step &&
  a.reps === b.reps &&
  a.meters === b.meters &&
  a.seconds === b.seconds;

/** Without the card and the parts that went into it. */
const without = (done: Done, index: number): Done =>
  Object.fromEntries(
    Object.entries(done).filter(([i, row]) => Number(i) !== index && row.joined !== index),
  );

/**
 * The rows of a running swim. A card with some of its repeats done still counts with all that can be
 * done of it, so that no other part gets longer and the swim stays in its limit when the rest is
 * ticked. That is all of them while the part is the same today, and else only the done ones.
 */
function cardsOf(plan: SwimPlan, state: Swimmer): SwimCard[] {
  const done: Done = { ...plan.done };
  /** Today's row of a card with repeats that can still be done. */
  const open = new Map<number, SwimRow>();
  for (const [key, card] of Object.entries(plan.done)) {
    const i = Number(key);
    const full = card.now?.repeats ?? 0;
    if (!card.now || card.repeats >= full) continue;
    const today = swimNow({ ...plan, done: without(done, i) }, state)[i]!;
    if (!today.now || !isSameForm(today.now, card.now)) continue;
    const most = Math.min(full, today.now.repeats);
    if (most <= card.repeats) continue;
    done[i] = { ...card, repeats: most };
    open.set(i, { ...today, now: { ...today.now, repeats: most } });
  }
  return swimNow({ ...plan, done }, state).map((row, i) => {
    const card = plan.done[i];
    if (!card) return { ...row, ticked: 0, of: row.now?.repeats ?? 0 };
    const ticked = card.repeats;
    // While some are open, the text is the one of today, because the body can have changed
    const shown = open.get(i) ?? row;
    const now = shown.now && card.now ? { ...shown.now, repeats: ticked } : null;
    return { ...shown, now, ticked, of: open.get(i)?.now?.repeats ?? ticked };
  });
}

/** The row without what only the screen needs. */
const rowOf = ({ ticked: _, of: __, ...row }: SwimCard): SwimRow => row;

/** `done` with this many repeats of the card, which is 0 for an untick. */
function ticked(done: Done, cards: SwimCard[], index: number, repeats: number): Done {
  const card = cards[index];
  if (!card) return done;
  const count = Math.max(0, Math.min(Math.floor(repeats), card.of));
  if (count === 0) return without(done, index);
  // A ticked card keeps its full row, so that the rest of it can be ticked later
  const next: Done = { ...done, [index]: { ...(done[index] ?? rowOf(card)), repeats: count } };
  cards.forEach((other, i) => {
    if (other.joined === index && !next[i]) next[i] = { ...rowOf(other), repeats: 0 };
  });
  return next;
}

/** The swim that is going on, which is the running workout with a `pool`. */
export function runningSwim(
  settings: () => Promise<SwimSettings>,
  bodies: Pick<BodyServices, "read">,
  workout: WorkoutServices,
  store: Pick<LocalStore, "get">,
): Pick<SwimServices, "start" | "running" | "tick" | "notHere" | "keep"> {
  const { swimmer } = swimmerFrom(settings, bodies);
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

  /** Changes the plan of the swim with this id, and nothing when it has ended. */
  const change = (id: string, f: (plan: SwimPlan) => SwimPlan) =>
    workout.change((r) => (r.session.id === id && r.pool ? { ...r, pool: f(r.pool) } : r));

  const nothing = { undo: async () => {} };

  /** Runs `work` with the running swim, or does nothing without one. */
  const withSwim = <T>(none: T, work: (r: Running, plan: SwimPlan) => Promise<T>): Promise<T> =>
    inTurn(async () => {
      const r = workout.running();
      return r?.pool ? work(r, r.pool) : none;
    });

  return {
    start: async (given, today, easy) => {
      // As it is now, because the caller may go on changing it
      const routine = structuredClone(given);
      if (!isPool(routine)) throw new Error("A swim needs a routine for swimming or water polo");
      await workout.resume();
      const other = workout.running();
      if (other) return { state: "running", name: other.session.name };
      const plan: SwimPlan = {
        ...{ parts: routine.parts, place: routine.place ?? "team", noBall: false, easy },
        ...{ noCornerFrom: null, asPlanned: [], accepted: {}, done: {} },
      };
      if (swum(await look(plan, today)).length === 0) return { state: "left-out", items: [] };
      const saved = await store.get("routine", routine.id);
      return workout.begin({
        session: {
          ...{ id: newUuid(), name: routine.name, startedAt: new Date().toISOString() },
          ...{ exercises: [], rest: null },
        },
        routineId: saved ? routine.id : null,
        sport: routine.sport,
        asPlanned: [],
        day: { routine, items: [], changes: [], targets: {} },
        states: {},
        planned: {},
        hurt: [],
        pool: plan,
      });
    },
    running: async (today) => {
      const plan = workout.running()?.pool;
      return plan ? look(plan, today) : null;
    },
    tick: (index, repeats, today) =>
      withSwim(undefined, async ({ session }, plan) => {
        const cards = await look(plan, today);
        await change(session.id, (now) => ({
          ...now,
          done: ticked(now.done, cards, index, repeats),
        }));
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
        } else return nothing;
        return { undo: () => inTurn(() => change(session.id, undo)) };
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
  });
  const pool = async () => {
    const [saved, drafts] = await Promise.all([routines.list(), routines.drafts()]);
    return { saved: saved.filter(isPool), drafts: drafts.filter(isPool) };
  };
  return {
    settings,
    ...swimmerFrom(settings, bodies),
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
