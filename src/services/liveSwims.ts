import { rowsNow } from "../core/allowed";
import { fitToLevel, type SwimLevel } from "../core/poolParts";
import { isPool, type PoolRoutine } from "../core/routineTypes";
import { swimNow } from "../core/swimNow";
import type { BodyServices } from "./bodyTypes";
import { liveRoutines } from "./liveRoutines";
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
        const { saved, drafts } = await pool();
        const fit = (routine: PoolRoutine) => ({
          ...routine,
          parts: routine.parts.map((part) => fitToLevel(part, level)),
        });
        for (const routine of saved) await routines.save(fit(routine));
        // After the save, which forgets the draft. The newest one is kept last, so it stays first.
        for (const draft of drafts.toReversed()) await routines.keepDraft(fit(draft));
      }),
  };
}
