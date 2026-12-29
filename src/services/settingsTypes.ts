/** What the person notes after a set: the reps left, the same as RIR, RPE, or nothing. */
export const EFFORTS = ["words", "rir", "rpe", "off"] as const;
export type Effort = (typeof EFFORTS)[number];

/** `suggest`: the next weight. `dark`: `null` follows the phone. */
export type Training = { suggest: boolean; effort: Effort; dark: boolean | null };

export interface SettingsServices {
  /** Whether the person has left Welcome once. */
  started(): Promise<boolean>;
  setStarted(): Promise<void>;
  training(): Promise<Training>;
  setTraining(change: Partial<Training>): Promise<void>;
  /** The last body weight that SparkyFitness gave, or null. */
  weightKg(): Promise<number | null>;
}
