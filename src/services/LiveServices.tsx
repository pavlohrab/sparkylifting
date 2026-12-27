import { useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { liveSettings } from "./liveSettings";
import { ServicesContext } from "./types";
import type { LiftingServices } from "./types";

/** Makes every live service once. */
export function LiveServices({ children }: { children: ReactNode }): ReactElement {
  const [services] = useState<LiftingServices>(() => ({ settings: liveSettings() }));
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}
