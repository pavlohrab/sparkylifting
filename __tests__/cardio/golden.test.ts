/**
 * The TypeScript of src/cardio/core answers as the mock's JavaScript does. golden.json is made by
 * golden/make.mjs; after a change in the mock, run it again and this names what differs.
 */
import * as calories from "../../src/cardio/core/calories";
import * as coach from "../../src/cardio/core/coach";
import * as programs from "../../src/cardio/core/programs";
import * as adapt from "../../src/cardio/core/rules/adapt";
import * as breaks from "../../src/cardio/core/rules/breaks";
import * as day from "../../src/cardio/core/rules/day";
import * as effort from "../../src/cardio/core/rules/effort";
import * as free from "../../src/cardio/core/rules/free";
import * as muscles from "../../src/cardio/core/rules/muscles";
import * as next from "../../src/cardio/core/rules/next";
import * as pain from "../../src/cardio/core/rules/pain";
import * as settings from "../../src/cardio/core/rules/settings";
import * as start from "../../src/cardio/core/rules/start";
import * as targets from "../../src/cardio/core/rules/targets";
import { SESSIONS, timer } from "../../src/cardio/core/sessions";
import { isDistance } from "../../src/cardio/core/distance/plans";
import { PLACE, WHY } from "../../src/cardio/core/words";
import golden from "./golden/golden.json";

/* The mock says an effort by what somebody can still say. The app names the effort, as the pool does. */
jest.mock("../../src/cardio/core/words", () => {
  const app = jest.requireActual("../../src/cardio/core/words");
  const said = new Map([
    ["The whole 5 km", "Race, 5 km"],
    ["Find an easy pace", "Find a pace at which you can talk"],
    ["Hold it steady", "Hold effort 3"],
    ["Ten minutes at a steady pace", "Ten minutes at a pace at which you can say a short sentence"],
    ["Light. Very easy.", "Light. You could sing."],
    ["A bit heavier. Steady.", "A bit heavier. Short sentences."],
    ["Heavier. This is hard.", "Heavier. Only a few words."],
    [
      "This should feel easy. If it doesn’t, slow down.",
      "This should feel easy. You can still talk in full sentences.",
    ],
    [
      "This should feel steady. If it is hard, go down 1%.",
      "Short sentences should still work here. If they don't, go down 1%.",
    ],
    [
      "Halfway. It is fine if this is hard.",
      "Halfway. If you can only say a few words now, that is fine.",
    ],
    [
      "3 minutes of full strokes. This should feel easy.",
      "3 minutes of full strokes. You should be able to talk in full sentences.",
    ],
    [
      "This should feel steady. If it is hard, slow down.",
      "Short sentences should still work here.",
    ],
    [
      "This should feel hard. Ease off whenever you need.",
      "This is hard. A few words at a time is fine.",
    ],
    [
      "Tap the button when it gets hard.",
      "Tap the button when you can only talk in short sentences.",
    ],
  ]);
  const mock = (x: unknown): unknown => {
    if (typeof x === "string")
      return (
        said.get(x) ??
        x.replace("minutes, until it is hard", "minutes until you tap Talking is hard now")
      );
    if (Array.isArray(x)) return x.map(mock);
    if (typeof x === "function")
      return (...given: unknown[]) => mock((x as (...a: unknown[]) => unknown)(...given));
    if (!x || typeof x !== "object") return x;
    return Object.fromEntries(Object.entries(x).map(([key, value]) => [key, mock(value)]));
  };
  return mock(app);
});

type Kit = {
  makeCases: (api: object) => unknown[];
  hashes: (api: object, cases: unknown[]) => Record<string, string>;
};
const kit: Kit = require("./golden/make.mjs");

/* the mock has no distance plans; they are held to the notes in distance.test.ts */
const without = <T>(all: Readonly<Record<string, T>>, of: (id: string) => string) =>
  Object.fromEntries(Object.entries(all).filter(([id]) => !isDistance(of(id))));

/** The app says what a plan is for and counts its weeks itself. The mock has both in the line. */
const MOCK_LINES: Record<string, string> = {
  walk: "Three walks a week, from 20 to 45 minutes",
  "ellip-1": "3 workouts a week, 8 weeks",
  "ellip-2": "One harder workout a week for eight weeks",
  "row-learn": "6 weeks, for beginners",
  "row-fit": "Eight weeks, up to 37 minutes",
  "row-2k": "Eight weeks to a 2 km test",
  "row-5k": "Eight weeks to a 5 km test",
  run: "Three times a week, from one-minute runs to 30 minutes",
  runs: "The slower way, with a walk as the third day",
  "run-ext": "One longer run a week until it reaches 5 km",
  "bike-1": "Three rides a week, 8 weeks",
  "bike-2": "Two rides a week, 8 weeks",
  "climb-16": "Three times a week, 8 weeks",
};
const PROGRAMS = Object.fromEntries(
  Object.entries(programs.PROGRAMS).map(([id, one]) => [
    id,
    { ...one, line: MOCK_LINES[id] ?? one.line },
  ]),
);

/**
 * The lengths that grow without a plan and the mock doesn't have: a longer walk stays an easy one, and
 * the bike has the same small steps as the others.
 */
const OURS = /^(tread-walk-(22|24|26|28|33|36|39|42|45)|bike-easy-\d+|climb-easy-18)m$/;

/** The mock goes on counting from the plan before, the app counts the weeks of this plan. */
const mockName = (id: string, name: string) =>
  id.startsWith("run-ext-") ? name.replace(/\d+/, (week) => `${+week + 12}`) : name;

const api = {
  CD: {
    sessions: without(
      Object.fromEntries(
        Object.entries(SESSIONS)
          .filter(([id]) => !OURS.test(id))
          .map(([id, one]) => [id, { ...one, name: mockName(id, one.name) }]),
      ),
      (id) => id.replace(/-w\d+-[abc]$/, ""),
    ),
    programs: without(PROGRAMS, (id) => id),
    timer,
  },
  CR: {
    ...adapt,
    ...breaks,
    ...day,
    ...effort,
    ...free,
    ...muscles,
    ...next,
    ...pain,
    ...settings,
    ...start,
    ...targets,
  },
  CC: coach,
  CAL: calories,
};

test("every case answers as the mock does", () => {
  // The app says a break and the way back in the words of lifting. The mock keeps its own.
  const mock = (key: "days" | "weekLower" | "threeQuarters" | "half", words: string) =>
    jest
      .spyOn(WHY, key)
      .mockImplementation((...said: unknown[]) => words.replace("%", String(said[0])));
  mock("days", "It has been % days, so we start a bit lower.");
  mock("weekLower", "First time back after a pain, one week lower.");
  mock("threeQuarters", "Back after a pain, three quarters today.");
  mock("half", "First time back after a pain, half today.");
  jest.replaceProperty(WHY, "firstWeekHard", "That was too hard, so keep it at effort 1 to 2.");
  jest.replaceProperty(WHY, "weekBack", "Twice too hard, so we go one week back.");
  jest.replaceProperty(
    WHY,
    "lighter",
    "That was too hard, so the same again a little lighter. Rest or go easy the day after.",
  );
  jest.replaceProperty(
    WHY,
    "longWhile",
    "It has been a long while, so we check your level and start again.",
  );
  jest.replaceProperty(WHY, "stepShorter", "Twice too hard, so one step shorter.");
  jest.replaceProperty(
    WHY,
    "sameLengthLighter",
    "That was too hard, so the same length a little lighter.",
  );
  jest.replaceProperty(WHY, "longEnough", "This is long enough, so the same length again.");
  jest.replaceProperty(WHY, "soreLegs", "Your legs are sore, so easy and flat today.");
  jest.replaceProperty(WHY, "notRested", "You are not rested, so the easy version today.");
  jest.replaceProperty(PLACE, "legsNotRested", "Your legs are not rested.");
  const expected: Record<string, string> = golden.hashes;
  // The length without a plan is not the mock's any more, see services/grows.test.ts
  const isShared = (name: string) => !name.startsWith("easyLen ");
  const cases = kit.makeCases(api).filter((c) => isShared((c as [string])[0]));
  const actual = kit.hashes(api, cases);
  const names = [...new Set([...Object.keys(expected).filter(isShared), ...Object.keys(actual)])];
  expect(names.filter((name) => actual[name] !== expected[name])).toEqual([]);
});
