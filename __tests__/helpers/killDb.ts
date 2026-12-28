import type { Db } from "../../src/services/store/db";

/**
 * A database for one life of the app. After `ops` steps the app is stopped: nothing is read or
 * written any more, and an open transaction is rolled back. The end of a transaction is two steps,
 * just before the commit and just after it, when the file has it and the app never hears of it.
 */
export function killDb(real: Db, ops = Infinity) {
  let left = ops;
  let open = 0;
  const life = {
    isDead: false,
    /** The stop came inside a transaction, or between its commit and the answer. */
    isInWrite: false,
    used: 0,
    db: null as unknown as Db,
    stopAfter: (more: number) => void (left = more),
  };
  const step = () => {
    life.used += 1;
    if (left-- <= 0 && !life.isDead) {
      life.isDead = true;
      life.isInWrite = open > 0;
    }
    if (life.isDead) throw new Error("The app is stopped");
  };
  const counted =
    <A extends unknown[], R>(call: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      step();
      return call(...args);
    };
  life.db = {
    exec: counted(real.exec),
    run: counted(real.run),
    all: counted(real.all) as Db["all"],
    first: counted(real.first) as Db["first"],
    transaction: async (task) => {
      step();
      open += 1;
      try {
        const result = await real.transaction(async () => {
          const made = await task(life.db);
          step();
          return made;
        });
        step();
        return result;
      } finally {
        open -= 1;
      }
    },
  };
  return life;
}
