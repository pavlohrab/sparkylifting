/** Cardio for screens and tests: the live one over a store in memory. */
import { mockStore } from "../../services/store/mockStore";
import type { LocalStore } from "../../services/store/storeTypes";
import { liveCardio } from "./live";
import { cardioStore } from "./store";
import type { CardioDeps, CardioServices, Record_, You } from "./types";

export function mockCardio(
  start: { you?: Partial<You>; records?: Record_[] } = {},
  deps: CardioDeps = {},
  store: LocalStore = mockStore(),
): CardioServices {
  const cardio = cardioStore(store);
  // The mock store writes at once, so the rows are there before the first read
  void cardio.write([
    ...(start.you
      ? [{ kind: "cardio-you" as const, id: "you", value: start.you, ifChange: 0 }]
      : []),
    ...(start.records ?? []).map((value) => ({
      kind: "cardio" as const,
      id: value.uid,
      value,
      ifChange: 0,
    })),
  ]);
  return liveCardio(cardio, deps);
}
