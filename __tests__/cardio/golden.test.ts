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
import { WHY } from "../../src/cardio/core/words";
import golden from "./golden/golden.json";

type Kit = {
  makeCases: (api: object) => unknown[];
  hashes: (api: object, cases: unknown[]) => Record<string, string>;
};
const kit: Kit = require("./golden/make.mjs");

const api = {
  CD: {
    sessions: SESSIONS,
    programs: programs.PROGRAMS,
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
  const expected: Record<string, string> = golden.hashes;
  const actual = kit.hashes(api, kit.makeCases(api));
  const names = [...new Set([...Object.keys(expected), ...Object.keys(actual)])];
  expect(names.filter((name) => actual[name] !== expected[name])).toEqual([]);
});
