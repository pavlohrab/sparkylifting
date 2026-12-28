/** Writing finished workouts into Android's Health Connect. */
export interface HealthServices {
  isOn(): Promise<boolean>;
  /** Asks for the permissions. `missing`: the phone has no Health Connect. */
  turnOn(): Promise<"on" | "refused" | "missing">;
  turnOff(): Promise<void>;
  /** Makes Health Connect have one record for each workout of this day. Nothing while off. */
  writeDay(date: string): Promise<void>;
  /** Whether the SparkyFitness app writes workouts there too. */
  otherAppWrites(): Promise<boolean>;
}
