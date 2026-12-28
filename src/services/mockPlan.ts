import type { Plan, TodayChoice } from "../core/week";
import { livePlan } from "./livePlan";
import type { PlanServices } from "./planTypes";
import { mockStore } from "./store/mockStore";
import type { LocalStore } from "./store/storeTypes";

/** The live one without a file. With `liveRoutines` on the same `store` they share the routines. */
export function mockPlan(
  start: { plan?: Plan; choice?: TodayChoice } = {},
  store: LocalStore = mockStore(),
): PlanServices {
  const { plan, choice } = start;
  // The store has them before this returns
  void store.write([
    ...(plan ? [{ kind: "plan" as const, id: "current", value: plan }] : []),
    ...(choice ? [{ kind: "setting" as const, id: "choice-today", value: choice }] : []),
  ]);
  let number = 0;
  return livePlan(store, () => {
    number += 1;
    return `routine-${number}`;
  });
}
