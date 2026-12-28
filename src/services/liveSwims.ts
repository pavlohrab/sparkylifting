import { fitToLevel } from "../core/poolParts";
import type { Routine } from "../core/routineTypes";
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
  const pool = async () =>
    (await store.list<Routine>("routine")).filter(
      (routine): routine is PoolRoutine => routine.sport !== "lift",
    );
  return {
    settings,
    set: (next) =>
      inTurn(async () => {
        const value = { ...(await settings()), ...next };
        await store.write([{ kind: "setting", id: "swim", value }]);
      }),
    hasPoolRoutines: async () => (await pool()).length > 0,
    shortenRoutines: (level) =>
      inTurn(async () => {
        const changes = (await pool()).map((routine) => ({
          kind: "routine" as const,
          id: routine.id,
          value: { ...routine, parts: routine.parts.map((part) => fitToLevel(part, level)) },
        }));
        await store.write(changes);
      }),
  };
}
