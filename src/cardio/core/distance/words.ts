/** Every text of the distance plans. */
import type { Title } from "../words";

export const DISTANCE: Record<string, Title> = {
  "run-10-start": ["Run 10 km, gentle start", "Run further, with a softer beginning"],
  "run-10": ["Run 10 km", "Run further without stopping"],
  "run-10-late": ["Run 10 km, the last weeks", "Run further, on the way to a longer plan"],
  "run-21": ["Run 21 km (half marathon)", "Run a long way without stopping"],
  "run-21-start": ["Run 21 km, gentle start", "Run further, from two runs a week"],
  "run-42": ["Run 42 km (marathon)", "Run the longest way. It takes a good part of your week"],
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
  food: "A long one. Take food and drink along",
  time: "Shorter than the plan: a long run stops at 3 hours 30 minutes",
};

export const DOOR = {
  "run-10": "You need a run of 6 km in the last 30 days.",
  "run-10-start": "You need a run of 5 km in the last 30 days.",
  "run-10-late": "You need a run of 6 km in the last 30 days.",
  "run-21": "You need a run of 10 km in the last 30 days and three runs a week.",
  "run-21-start": "You need a run of 10 km in the last 30 days and two runs a week.",
  "run-42":
    "You need to have run 21 km, 16 km in the last 30 days, three runs a week and 8:00 per km or faster. Type your distances in.",
  ended: "No run for 30 days, so this plan has ended. Choose the plan that fits you now.",
  button: (name: string) => `Use ${name}`,
};
