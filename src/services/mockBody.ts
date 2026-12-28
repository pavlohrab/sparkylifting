import type { Body, Injury, Mark } from "../core/body";
import type { BodyServices } from "./bodyTypes";
import { liveBody } from "./liveBody";
import type { Kind, LocalStore, Row } from "./store/storeTypes";

/** The rows of a store, without a file. */
function rowsInMemory(marks: Mark[]): Pick<LocalStore, "list" | "row" | "write"> {
  const rows = new Map<string, Row>();
  const row = (kind: Kind, id: string) => rows.get(`${kind} ${id}`) ?? null;
  const put = (kind: Kind, id: string, value: unknown) => {
    const change = (row(kind, id)?.change ?? 0) + 1;
    rows.set(`${kind} ${id}`, { kind, id, value, shape: 1, change, deleted: value === null });
  };
  for (const mark of structuredClone(marks)) put("mark", mark.id, mark);
  return {
    list: async <T>(kind: Kind) =>
      structuredClone([...rows.values()].filter((one) => one.kind === kind && !one.deleted)).map(
        ({ value }) => value as T,
      ),
    row: async (kind, id) => structuredClone(row(kind, id)),
    write: async (changes) => {
      const fits = changes.every(
        ({ kind, id, ifChange }) =>
          ifChange === undefined || ifChange === (row(kind, id)?.change ?? 0),
      );
      if (fits) for (const { kind, id, value } of structuredClone(changes)) put(kind, id, value);
      return fits;
    },
  };
}

const isInjury = (entry: Mark | Injury): entry is Injury => "area" in entry;

/** The live one without a file. All but the marks stays as it was at the start. */
export function mockBody(start: Partial<Body> = {}): BodyServices {
  const { marks = [], over = [], ...others } = structuredClone(start);
  const closed = over.filter((entry): entry is Mark => !isInjury(entry));
  const rows = [...marks, ...closed];
  let number = 0;
  const newId = (): string => {
    number += 1;
    const id = `mark-${number}`;
    return rows.some((one) => one.id === id) ? newId() : id;
  };
  const live = liveBody(rowsInMemory(rows), newId);
  return {
    ...live,
    read: async (today) => {
      const body = await live.read(today);
      return structuredClone({
        ...body,
        ...others,
        over: [...over.filter(isInjury), ...body.over],
      });
    },
  };
}
