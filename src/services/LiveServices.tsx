import { useMemo } from "react";
import type { ReactElement, ReactNode } from "react";
import { liveBody } from "./liveBody";
import { liveConnection } from "./liveConnection";
import { liveExercises } from "./liveExercises";
import { liveHistory } from "./liveHistory";
import { livePlan } from "./livePlan";
import { liveRoutines } from "./liveRoutines";
import { liveSettings } from "./liveSettings";
import type { LocalStore } from "./store/storeTypes";
import { ServicesContext } from "./types";
import type { LiftingServices } from "./types";

/** Makes every live service once for each store. */
export function LiveServices(p: { store: LocalStore; children: ReactNode }): ReactElement {
  const { store, children } = p;
  const services = useMemo<LiftingServices>(() => {
    const exercises = liveExercises(store);
    return {
      body: liveBody(store, exercises),
      connection: liveConnection(store),
      exercises,
      history: liveHistory(store, exercises),
      plan: livePlan(store),
      routines: liveRoutines(store),
      settings: liveSettings(store),
    };
  }, [store]);
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}
