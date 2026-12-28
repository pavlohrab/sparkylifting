/** Writing finished workouts into Android's Health Connect. */
export interface HealthServices {
  isOn(): Promise<boolean>;
  /** What we may do now. A permission can be taken away while the switch is on. */
  access(): Promise<"allowed" | "refused" | "missing">;
  /** Asks for the permissions. `missing`: the phone has no Health Connect. */
  turnOn(): Promise<"on" | "refused" | "missing">;
  turnOff(): Promise<void>;
  /** Opens Health Connect, where the permissions are given. */
  openSettings(): void;
  /** Makes Health Connect have one record for each workout of this day. Nothing while off. */
  writeDay(date: string): Promise<void>;
  /** Whether the SparkyFitness app writes workouts there too. */
  otherAppWrites(): Promise<boolean>;
}
