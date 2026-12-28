/** The rows on Train of the cardio routines. */
import { sessionById, SESSIONS } from "../cardio/core";
import { CARDIO } from "../cardio/switch";
import { momentOf } from "../core/body";
import type { CardioRoutine } from "../core/routineTypes";
import { addLog } from "../log";
import { isEmptyName } from "../services/exercisesTypes";
import type { LiftingServices } from "../services/types";
import { MACHINES } from "./cardioNames";
import type { Entry } from "./TrainRow";

const failed = (what: string, error: unknown) =>
  addLog(`[Lifting] Could not ${what}: ${error}`, "ERROR");

/** A newer version can have machines and workouts that this one doesn't. Its row stays stored. */
const isKnown = ({ machine, workout }: CardioRoutine) =>
  Object.hasOwn(MACHINES, machine) && (!workout || Object.hasOwn(SESSIONS, workout));

/** With cardio off, a cardio routine is as if it weren't there. */
export async function readCardio({ cardio, cardioRoutines }: LiftingServices): Promise<Entry[]> {
  if (!CARDIO) return [];
  const [saved, drafts] = (await Promise.all([cardioRoutines.list(), cardioRoutines.drafts()])).map(
    (routines) => routines.filter(isKnown),
  ) as [CardioRoutine[], CardioRoutine[]];
  const unsaved = drafts.filter((draft) => !saved.some(({ id }) => id === draft.id));
  const today = momentOf(new Date()).day;
  const entry = async (routine: CardioRoutine): Promise<Entry> => {
    const { machine, workout } = routine;
    const about = {
      routine,
      name: isEmptyName(routine.name) ? "New routine" : routine.name,
      isSaved: saved.some(({ id }) => id === routine.id),
      hasDraft: drafts.some(({ id }) => id === routine.id),
    };
    // A routine that is called after its machine doesn't say it twice
    const sized = (min: number) =>
      about.name === MACHINES[machine].name
        ? `${min} min`
        : `${MACHINES[machine].name}, ${min} min`;
    try {
      const offer = await cardio.today(today, machine);
      if (offer.state === "closed") return { ...about, size: offer.line, shows: "", waits: true };
      if (workout) {
        return { ...about, size: sized(Math.round(sessionById(workout).min)), shows: workout };
      }
      if (offer.state !== "offer") return { ...about, size: MACHINES[machine].name, shows: "" };
      return { ...about, size: offer.line || sized(offer.min), shows: offer.session.id };
    } catch (error) {
      failed("show a cardio routine for today", error);
      return { ...about, size: MACHINES[machine].name, shows: "" };
    }
  };
  return Promise.all([...saved, ...unsaved].map(entry));
}
