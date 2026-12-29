/** Every text of the distance plans. */
import type { Title } from "../words";

export const DISTANCE: Record<string, Title> = {
  "run-10-start": ["Run 10 km, gentle start", "Run further, with a softer beginning"],
  "run-10": ["Run 10 km", "Run further without stopping"],
};

export const SESSION = {
  easy: (km: number) => `Easy run, ${km} km`,
  long: (km: number) => `Long run, ${km} km`,
  strides: "Easy run with strides",
  hard: "Hard repeats",
  steady: "Steady blocks",
  short: "Short easy run",
  line: (week: number, plan: string) => `Week ${week} of ${plan}`,
  longest: (km: number) => `Shorter today: your longest run of the last 30 days is ${km} km`,
  afterBreak: "An easy, shorter week after your break",
  afterPain: "Shorter after the pain",
  week: "Shorter today, so that the week doesn’t grow too fast",
};

export const DOOR = {
  "run-10": "You need a run of 6 km in the last 30 days.",
  "run-10-start": "You need a run of 5 km in the last 30 days.",
  ended: "No run for 30 days, so this plan has ended. Choose the plan that fits you now.",
  button: (name: string) => `Use ${name}`,
};
