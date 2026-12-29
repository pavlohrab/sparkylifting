import { EFFORTS, SPORTS } from "./settingsTypes";
import type { SettingsServices, Training } from "./settingsTypes";
import type { LocalStore } from "./store/storeTypes";

const ROW = { kind: "setting", id: "training" } as const;

/** Each setting that can't be read has its first value. */
export async function readTraining(store: LocalStore): Promise<Training> {
  const saved = (await store.get<Partial<Training>>(ROW.kind, ROW.id)) ?? {};
  const sport = SPORTS.find((each) => each === saved.sport);
  return {
    ...(sport && { sport }),
    suggest: saved.suggest !== false,
    effort: EFFORTS.find((effort) => effort === saved.effort) ?? "words",
    dark: typeof saved.dark === "boolean" ? saved.dark : null,
  };
}

export function liveSettings(store: LocalStore): SettingsServices {
  /** One after another, or two quick taps would write over each other. */
  let before: Promise<unknown> = Promise.resolve();
  return {
    started: async () => (await store.get("setting", "started")) === true,
    weightKg: () => store.get<number>("setting", "body-weight"),
    setStarted: async () => {
      await store.write([{ kind: "setting", id: "started", value: true }]);
    },
    training: () => readTraining(store),
    setTraining: (change) => {
      const next = before.then(async () => {
        const value = { ...(await readTraining(store)), ...change };
        await store.write([{ ...ROW, value }]);
      });
      before = next.catch(() => {});
      return next;
    },
  };
}
