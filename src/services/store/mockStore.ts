import type { Change, Kind, LocalStore, Row } from "./storeTypes";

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
  structuredClone(start).forEach(put);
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
      const fits = changes.every(
        ({ kind, id, ifChange }) =>
          ifChange === undefined || ifChange === (find(kind, id)?.change ?? 0),
      );
      if (fits) structuredClone(changes).forEach(put);
      return fits;
    },
    link: async () => null,
    links: async () => [],
    findLink: async () => null,
    waiting: async () => [],
    unreadable: async () => [],
  };
}
