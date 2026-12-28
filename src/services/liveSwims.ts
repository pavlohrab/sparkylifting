import { rowsNow } from "../core/allowed";
import { fitToLevel, type SwimLevel } from "../core/poolParts";
import { isPool, type PoolRoutine, type Routine } from "../core/routineTypes";
import { swimNow } from "../core/swimNow";
import type { BodyServices } from "./bodyTypes";
import { type Draft, liveRoutines } from "./liveRoutines";
import type { Change, LocalStore } from "./store/storeTypes";
import type { SwimServices, SwimSettings } from "./swimsTypes";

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

export function liveSwims(store: LocalStore, bodies: Pick<BodyServices, "read">): SwimServices {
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
