/**
 * Runs in a process of its own: `file action at`. Kills itself before call number `at` that the
 * action makes to SQLite. Ends normally when the action makes fewer.
 */
import { liveBody } from "../../src/services/liveBody";
import { openStore } from "../../src/services/store/openStore";
import { createFileTestDb } from "./testDb";

type Method = (...args: unknown[]) => unknown;

const { DatabaseSync, StatementSync } = require("node:sqlite") as {
  DatabaseSync: { prototype: Record<string, Method> };
  StatementSync: { prototype: Record<string, Method> };
};

const [file = "", action = "", at = ""] = process.argv.slice(2);
const now = { day: "2026-12-27", at: "2026-12-27T10:00:00.000Z" };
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

async function main() {
  const exercises = { muscles: async () => null };
  const body = liveBody(await openStore(await createFileTestDb(file)), exercises);
  const actions = {
    mark: () => body.mark(["front-delts", "chest"], "hurt", now),
    unmark: () => body.unmark(["front-delts", "biceps"], now),
    addInjury: () => body.addInjury({ area: "shoulder", side: "right", cleared: null, from: now }),
    healed: () => body.healed("shoulder", "left", now),
  };
  const act = actions[action.replace("undo ", "") as keyof typeof actions];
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
