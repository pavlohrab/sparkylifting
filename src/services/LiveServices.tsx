import { useEffect, useMemo } from "react";
import type { ReactElement, ReactNode } from "react";
import { liveBackup } from "./liveBackup";
import { liveAppCardio } from "./cardioApp";
import { liveBody } from "./liveBody";
import { liveConnection } from "./liveConnection";
import { liveExercises } from "./liveExercises";
import { liveHealth, writingHealth } from "./liveHealth";
import { liveHistory } from "./liveHistory";
import { livePlan } from "./livePlan";
import { livePrograms } from "./livePrograms";
import { liveReminders } from "./liveReminders";
import { liveReview } from "./liveReview";
import { liveHevy } from "./liveHevy";
import { cardioRoutines, liveRoutines } from "./liveRoutines";
import { liveSettings } from "./liveSettings";
import { liveSwims } from "./liveSwims";
import { liveSync } from "./liveSync";
import { liveWorkout } from "./liveWorkout";
import type { LocalStore } from "./store/storeTypes";
import { ServicesContext } from "./types";
import type { LiftingServices } from "./types";

/** Makes every live service once for each store. */
export function LiveServices(p: {
  store: LocalStore;
  /** Opens the store again and draws every screen anew, after a copy has replaced everything. */
  openAgain: () => Promise<void>;
  children: ReactNode;
}): ReactElement {
  const { openAgain, children } = p;
  const health = useMemo(() => liveHealth(p.store), [p.store]);
  const sync = useMemo(
    // Also a correction from the web goes on to Health Connect
    () => liveSync(writingHealth(p.store, health), liveConnection(p.store)),
    [p.store, health],
  );
  useEffect(() => sync.listen(), [sync]);
  const services = useMemo<LiftingServices>(() => {
    // Its writes start a sync
    const store = sync.store;
    const exercises = liveExercises(store);
    const body = liveBody(store, exercises);
    const history = liveHistory(store, exercises, body);
    const programs = livePrograms(store);
    const workout = liveWorkout(store, body, undefined, programs);
    const plan = livePlan(store);
    const reminders = liveReminders(store, history, body);
    const routines = liveRoutines(store);
    return {
      backup: liveBackup(store, openAgain),
      hevy: liveHevy(store, routines, sync.readHistory),
      body,
      cardio: liveAppCardio(store, { body, workout }),
      cardioRoutines: cardioRoutines(store),
      connection: sync.connection,
      exercises,
      health,
      history,
      plan,
      programs,
      reminders,
      review: liveReview(store, { body, plan, reminders, routines, workout }),
      routines,
      settings: liveSettings(store),
      swims: liveSwims(store, body, workout),
      sync,
      workout,
    };
  }, [sync, health, openAgain]);
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}
