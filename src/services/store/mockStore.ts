import type { Change, Kind, LocalStore, Row } from "./storeTypes";

/** A value as the real store gives it back. It refuses one that has no JSON. */
function throughJson({ kind, id, value, ifChange }: Change): Change {
  if (value === null) return { kind, id, value, ifChange };
  const text: string | undefined = JSON.stringify(value);
  if (text === undefined || text === "null") {
    throw new Error(`Could not write ${kind} ${id}: the value has no JSON`);
  }
  return { kind, id, value: JSON.parse(text) as unknown, ifChange };
}

/** The rows of a store, without a file and without links. */
export function mockStore(start: Change[] = []): LocalStore {
  const rows = new Map<string, Row>();
  const find = (kind: Kind, id: string) => rows.get(`${kind} ${id}`) ?? null;
  const put = ({ kind, id, value }: Change) => {
    const old = find(kind, id);
    if (value === null && !old) return;
    const change = (old?.change ?? 0) + 1;
    rows.set(`${kind} ${id}`, { kind, id, value, shape: 1, change, deleted: value === null });
  };
  start.map(throughJson).forEach(put);
  const sorted = () => {
    const keys = [...rows.keys()].sort();
    return structuredClone(keys.flatMap((key) => rows.get(key) ?? []));
  };
  return {
    get: async <T>(kind: Kind, id: string) =>
      structuredClone(find(kind, id)?.value ?? null) as T | null,
    list: async <T>(kind: Kind) =>
      sorted()
        .filter((row) => row.kind === kind && !row.deleted)
        .map(({ value }) => value as T),
    row: async (kind, id) => structuredClone(find(kind, id)),
    rows: async () => sorted(),
    write: async (changes) => {
      // All of them first, so one that is refused leaves the others unwritten
      const texts = changes.map(throughJson);
      const fits = changes.every(
        ({ kind, id, ifChange }) =>
          ifChange === undefined || ifChange === (find(kind, id)?.change ?? 0),
      );
      if (fits) texts.forEach(put);
      return fits;
    },
    link: async () => null,
    links: async () => [],
    findLink: async () => null,
    waiting: async () => [],
    unreadable: async () => [],
  };
}
