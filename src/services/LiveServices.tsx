import { useMemo } from "react";
import type { ReactElement, ReactNode } from "react";
import { liveExercises } from "./liveExercises";
import { liveSettings } from "./liveSettings";
import type { LocalStore } from "./store/storeTypes";
import { ServicesContext } from "./types";
import type { LiftingServices } from "./types";

/** Makes every live service once for each store. */
export function LiveServices(p: { store: LocalStore; children: ReactNode }): ReactElement {
  const { store, children } = p;
  const services = useMemo<LiftingServices>(
    () => ({ settings: liveSettings(store), exercises: liveExercises(store) }),
    [store],
  );
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}
