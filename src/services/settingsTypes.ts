export interface SettingsServices {
  /** Whether the person has left Welcome once. */
  started(): Promise<boolean>;
  setStarted(): Promise<void>;
}
