/** Cardio as the app has it: with the body, the week and the other workouts. */
import type { Muscle } from "../catalog/types";
import { liveCardio } from "../cardio/services/live";
import { cardioStore } from "../cardio/services/store";
import type { CardioServices, DayFacts, MarkBack, Record_ } from "../cardio/services/types";
import { dayBefore, isArea, musclesOf } from "../core/body";
import type { Body } from "../core/body";
import { areasOf, lastOver, stateOf } from "../core/bodyState";
import { addLog } from "../log";
import type { BodyServices } from "./bodyTypes";
import { cardioMuscles } from "./cardioTired";
import type { LocalStore } from "./store/storeTypes";
import { partSignals } from "./restAlarm";
import { marksBack } from "./takeBack";
import type { WorkoutServices } from "./workoutTypes";

/** `onChange` tells of every write of cardio. The answer stops it. */
export type AppCardio = CardioServices & { onChange(f: () => void): () => void };

const LEGS: Muscle[] = ["quads", "hamstrings", "glutes", "calves", "adductors"];
/** An exercise with one of these first is a leg day. */
const LEG_DAY: Muscle[] = ["quads", "hamstrings", "glutes", "adductors"];

export function liveAppCardio(
  store: LocalStore,
  app: { body: BodyServices; workout: WorkoutServices },
): AppCardio {
  const listeners = new Set<() => void>();
  const own = cardioStore(store);

  /**
   * The injuries that have healed, and the pains from lifting and swimming that are over. A pain
   * from cardio is in cardio's own log, so its mark doesn't count a second time.
   */
  async function healed(body: Body): Promise<NonNullable<DayFacts["healed"]>> {
    const records = await store.list<Record_>("cardio");
    // Cardio's log has a muscle only when the workout kept the pain there
    const inLog = (id: string, muscle: Muscle) =>
      records.some(
        ({ hurt, marked }) =>
          !!marked?.opened.includes(id) && isArea(hurt) && musclesOf(hurt).includes(muscle),
      );
    const out: { area: string; day: number }[] = [];
    for (const entry of body.over) {
      // Not one that was set by mistake, and no soreness
      if (!entry.to || !lastOver(body, null, (other) => other === entry)) continue;
      if ("muscle" in entry && inLog(entry.id, entry.muscle)) {
        const said = await app.body.lastSaid(entry.muscle);
        if (!said || said < entry.from.day) continue;
      }
      const only = { ...body, injuries: [], marks: [] };
      const areas = areasOf(
        "muscle" in entry ? { ...only, marks: [entry] } : { ...only, injuries: [entry] },
      );
      const day = Date.parse(entry.to.day) / 86_400_000;
      out.push(...areas.map((area) => ({ area, day })));
    }
    return out;
  }

  async function facts(day: string): Promise<DayFacts> {
    const [body, days] = await Promise.all([app.body.read(day), app.body.trainingDays(day, 2)]);
    const injured = body.injuries.map(({ area }) => area);
    const legsOn = (date: string) =>
      days.some((one) => one.date === date && LEG_DAY.some((m) => (one.sets[m] ?? 0) >= 1));
    return {
      hurt: injured,
      injured,
      healed: await healed(body),
      marks: body.marks,
      legs: legsOn(day),
      legsPrev: legsOn(dayBefore(day, 1)),
      sore: LEGS.some((m) => stateOf(m, body, day) === "sore"),
      notRested: LEGS.some((m) => body.tired[m]),
    };
  }

  /** As for a deleted lift. */
  async function back(entry: Record_): Promise<MarkBack[]> {
    const { uid: sessionId, finishedAt, marked } = entry;
    if (!finishedAt || !marked) return [];
    const snapshot = { sessionId, finishedAt, marks: marked };
    const steps = await marksBack(store, snapshot, app.workout.running(), marked.at);
    return steps.filter((step) => step !== null) as MarkBack[];
  }

  /** Plans when each later part of the running workout starts. None while paused or over. */
  async function signals() {
    const view = await cardio.running();
    if (!view || view.paused || view.over) return partSignals("", []);
    const { session, steps } = view.running;
    const dates: number[] = [];
    let start = 0;
    for (const step of steps) {
      if (!step.same && start > view.position) {
        dates.push(Math.round(Date.now() + (start - view.position) * 1000));
      }
      // Nobody knows when a part without a length ends
      if (step.open) break;
      start += step.sec;
    }
    return partSignals(session.name, dates);
  }

  const cardio: CardioServices = liveCardio(
    {
      ...own,
      write: async (changes) => {
        const isWritten = await own.write(changes);
        if (isWritten) listeners.forEach((f) => f());
        if (isWritten && changes.some((change) => change.kind === "cardio-running")) {
          void signals().catch((error) => addLog(`[Cardio] No signals: ${error}`, "WARNING"));
        }
        return isWritten;
      },
    },
    {
      facts,
      marks: async (day) => (await app.body.read(day)).marks,
      exercises: cardioMuscles,
      marksBack: back,
      other: {
        runningName: async () => {
          await app.workout.resume();
          return app.workout.running()?.session.name ?? null;
        },
      },
    },
  );
  return {
    ...cardio,
    onChange: (f) => {
      listeners.add(f);
      return () => void listeners.delete(f);
    },
  };
}
