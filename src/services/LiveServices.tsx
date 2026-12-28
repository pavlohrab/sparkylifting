import { useMemo } from "react";
import type { ReactElement, ReactNode } from "react";
import { liveRoutines } from "./liveRoutines";
import { liveSettings } from "./liveSettings";
import type { LocalStore } from "./store/storeTypes";
import { ServicesContext } from "./types";
import type { LiftingServices } from "./types";

/** Makes every live service once for each store. */
export function LiveServices(p: { store: LocalStore; children: ReactNode }): ReactElement {
  const { store, children } = p;
  const services = useMemo<LiftingServices>(
    () => ({ routines: liveRoutines(store), settings: liveSettings(store) }),
    [store],
  );
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}
