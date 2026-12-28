import type { SwimLevel } from "../core/poolParts";

export interface SettingsServices {
  /** Whether the person has left Welcome once. */
  started(): Promise<boolean>;
  setStarted(): Promise<void>;
  /** The longest swim without stopping. `null` until the person says it. */
  swimLevel(): Promise<SwimLevel | null>;
  setSwimLevel(level: SwimLevel): Promise<void>;
}
