/**
 * Runs in a process of its own: `file action at`. Kills itself before call number `at` that the
 * action makes to SQLite. Ends normally when the action makes fewer.
 */
import { livePlan } from "../../src/services/livePlan";
import { liveRoutines } from "../../src/services/liveRoutines";
import { openStore } from "../../src/services/store/openStore";
import { createFileTestDb } from "./testDb";

type Method = (...args: unknown[]) => unknown;

const { DatabaseSync, StatementSync } = require("node:sqlite") as {
  DatabaseSync: { prototype: Record<string, Method> };
  StatementSync: { prototype: Record<string, Method> };
};

const [file = "", action = "", at = ""] = process.argv.slice(2);
let left = Infinity;

function killBefore(prototype: Record<string, Method>, name: string) {
  const call = prototype[name]!;
  prototype[name] = function (this: unknown, ...args) {
    left -= 1;
    if (left === 0) process.kill(process.pid, "SIGKILL");
    return call.apply(this, args);
  };
}
for (const name of ["exec", "close"]) killBefore(DatabaseSync.prototype, name);
for (const name of ["run", "all", "get"]) killBefore(StatementSync.prototype, name);

const ready = {
  id: "two",
  name: "Two days",
  place: "gym" as const,
  level: "beginner" as const,
  note: "",
  mode: "in-order" as const,
  daysPerWeek: 2,
  routines: ["One", "Two"].map((name) => ({
    name,
    exercises: [{ id: "plank", sets: 2, repsMin: 30, repsMax: 60, program: null }],
  })),
};

async function main() {
  const store = await openStore(await createFileTestDb(file));
  const act = () =>
    action.endsWith("use")
      ? livePlan(store).use(ready, "2026-12-28")
      : liveRoutines(store).remove("pull");
  if (action.startsWith("undo")) {
    const { undo } = await act();
    left = Number(at);
    await undo();
  } else {
    left = Number(at);
    await act();
  }
  left = Infinity;
}
main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
