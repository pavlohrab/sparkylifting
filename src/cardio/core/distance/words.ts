/** Every text of the distance plans. */
import type { Title } from "../words";

export const DISTANCE: Record<string, Title> = {
  "run-10-start": [
    "Run 10 km, gentle start",
    "For a longest run of 5 km, then the same as Run 10 km",
  ],
  "run-10": ["Run 10 km", "For running farther without stopping"],
  "run-10-late": ["Run 10 km, second half", "For a longest run of 8 km, on the way to 21 km"],
  "run-21": ["Run 21 km (half marathon)", "For a half marathon without stopping"],
  "run-21-start": ["Run 21 km, gentle start", "For two runs now, with a short third one at first"],
  "run-42": [
    "Run 42 km (marathon)",
    "For a whole marathon, with long runs of up to 3 hours 30 minutes",
  ],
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
  food: "Take food and drink along",
  time: "Shorter than the plan: a long run stops at 3 hours 30 minutes",
};

export const DOOR = {
  far: (km: number) => `You need a run of ${km} km in the last 30 days.`,
  once: (km: number) => `You need to have run ${km} km once.`,
  often: (runs: string) => `You need ${runs} runs in the last 14 days.`,
  weeks: "You need three runs a week in 6 of the last 10 weeks.",
  typed: "Type in the distance of your easy runs, so that we know your pace.",
  pace: "You need an easy pace of 8:00 per km or faster.",
  injury: (area: string) => `This plan opens 3 months after your ${area} injury has healed.`,
  ended: "You didn’t run for 30 days, so this plan has ended. Choose the plan that fits you now.",
  rest: (km: number, long: string) => `You ran ${km} km. Don’t run for ${long} after it.`,
  button: (name: string) => `See ${name}`,
};
