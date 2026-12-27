import { openStore } from "../src/services/store/openStore";
import { addLog } from "../src/log";
import { createRawTestDb } from "./helpers/testDb";

const spies = () =>
  (["log", "warn", "error"] as const).map((name) =>
    jest.spyOn(console, name).mockImplementation(() => {}),
  );

afterEach(() => jest.restoreAllMocks());

it("writes each status to its console method", () => {
  const [log, warn, error] = spies();
  addLog("one", "INFO");
  addLog("two", "WARNING");
  addLog("three", "ERROR");
  expect(log!.mock.calls).toEqual([["one"]]);
  expect(warn!.mock.calls).toEqual([["two"]]);
  expect(error!.mock.calls).toEqual([["three"]]);
});

it("names a damaged row and link by kind and id, never by their text", async () => {
  const db = createRawTestDb();
  const store = await openStore(db);
  await store.write(
    [{ kind: "workout", id: "a", value: 1 }],
    [
      {
        account: "ann",
        kind: "workout",
        id: "a",
        link: {
          serverId: "17",
          state: "linked",
          sentChange: 1,
          revision: null,
          original: null,
        },
      },
    ],
  );
  // The parser of Node quotes such a text in its message.
  await db.run("UPDATE store_rows SET value = 'secret'");
  await db.run("UPDATE store_links SET original = 'secret'");
  const written = spies();

  await store.rows();
  await store.links();
  const thrown = await Promise.all(
    [store.row("workout", "a"), store.link("ann", "workout", "a")].map((read) =>
      read.catch(String),
    ),
  );

  const lines = [...written.flatMap((spy) => spy.mock.calls.flat()), ...thrown];
  expect(lines).toHaveLength(4);
  for (const line of lines) {
    expect(line).toContain("workout a");
    expect(line).not.toContain("secret");
  }
  db.close();
});
