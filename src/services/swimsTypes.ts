import type { SwimLevel } from "../core/poolParts";

export type SwimSettings = {
  /** Everything about swimming and water polo shows only while this is true. */
  on: boolean;
  /** The longest swim without stopping. `null` until the person says it. */
  level: SwimLevel | null;
  /** Seconds per 100 m. */
  pace: number | null;
  poolMeters: number;
  /** The day of the last tap on No ball today. It counts on that day only. */
  noBallOn: string | null;
  /** The same for At team training today. */
  atTeamOn: string | null;
};

export interface SwimServices {
  settings(): Promise<SwimSettings>;
  set(s: Partial<SwimSettings>): Promise<void>;
  /** Whether a saved routine is for swimming or water polo. */
  hasPoolRoutines(): Promise<boolean>;
  /** Fits every saved pool routine to this level. */
  shortenRoutines(level: SwimLevel): Promise<void>;
}
