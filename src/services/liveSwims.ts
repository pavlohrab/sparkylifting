import { fitToLevel } from "../core/poolParts";
import type { Routine } from "../core/routineTypes";
import type { Draft } from "./liveRoutines";
import type { LocalStore } from "./store/storeTypes";
import type { SwimServices, SwimSettings } from "./swimsTypes";

const START: SwimSettings = {
  on: false,
  level: null,
  pace: null,
  poolMeters: 25,
  noBallOn: null,
  atTeamOn: null,
};

type PoolRoutine = Extract<Routine, { sport: "swim" | "polo" }>;

const isPool = (routine: Routine | undefined): routine is PoolRoutine =>
  routine?.sport === "swim" || routine?.sport === "polo";

export function liveSwims(store: LocalStore): SwimServices {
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
  /** The saved pool routines and the unsaved ones, so that saving one later doesn't undo this. */
  const pool = async () => {
    const saved = await store.list<Routine>("routine");
    const drafts = await store.list<Draft>("draft");
    return {
      saved: saved.filter(isPool),
      drafts: drafts.flatMap(({ at, routine }) => (isPool(routine) ? [{ at, routine }] : [])),
    };
  };
  return {
    settings,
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
        const { saved, drafts } = await pool();
        const fit = (routine: PoolRoutine) => ({
          ...routine,
          parts: routine.parts.map((part) => fitToLevel(part, level)),
        });
        await store.write([
          ...saved.map((each) => ({ kind: "routine" as const, id: each.id, value: fit(each) })),
          ...drafts.map(({ at, routine }) => ({
            kind: "draft" as const,
            id: routine.id,
            value: { at, routine: fit(routine) },
          })),
        ]);
      }),
  };
}
