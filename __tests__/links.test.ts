import { openStore } from '../src/services/store/openStore';
import type {
  Link,
  LocalStore,
} from '../src/services/store/storeTypes';
import type { Db } from '../src/services/store/db';
import { addLog } from '../src/log';
import { createRawTestDb } from './helpers/testDb';

jest.mock('../src/log', () => ({ addLog: jest.fn() }));

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;

beforeEach(async () => {
  jest.mocked(addLog).mockClear();
  db = createRawTestDb();
  store = await openStore(db);
});
afterEach(() => db.close());

const linkOf = (part: Partial<Link> = {}): Link => ({
  serverId: '17',
  state: 'linked',
  sentChange: 1,
  revision: null,
  original: { name: 'Push' },
  ...part,
});

const put = (id: string, value: unknown, ifChange?: number) =>
  store.write([{ kind: 'workout', id, value, ifChange }]);

const setLink = (id: string, link: Link | null, account = 'ann') =>
  store.write([], [{ account, kind: 'workout', id, link }]);

const waitingIds = async (account = 'ann') =>
  (await store.waiting(account, 'workout')).map(({ id }) => id);

/** The same database, whose `run` throws at the given call. */
function failingAt(call: number): Db {
  let calls = 0;
  const wrap = (inner: Db): Db => ({
    ...inner,
    run: async (sql, params) => {
      calls += 1;
      if (calls === call) throw new Error('disk I/O error');
      return inner.run(sql, params);
    },
    transaction: (task) => inner.transaction((tx) => task(wrap(tx))),
  });
  return wrap(db);
}

/** Makes the `original` of a link unreadable, as a damaged file would. */
async function damageLink(id: string) {
  const tables = await db.all<{ name: string }>(
    `SELECT name FROM sqlite_master
     WHERE type = 'table' AND sql LIKE '%original%'`
  );
  expect(tables).toHaveLength(1);
  const { changes } = await db.run(
    `UPDATE ${tables[0]!.name} SET original = '{"name":' WHERE id = ?`,
    [id]
  );
  expect(changes).toBe(1);
}

describe('a link', () => {
  it('gives back what was written, for its own account and kind', async () => {
    const link = linkOf({
      revision: 4,
      original: { name: 'Push', sets: [{ kg: 42.5 }], note: null },
    });
    expect(await setLink('a', link)).toBe(true);

    expect(await store.link('ann', 'workout', 'a')).toEqual(link);
    expect(await store.link('ben', 'workout', 'a')).toBeNull();
    expect(await store.link('ann', 'routine', 'a')).toBeNull();
    expect(await store.link('ann', 'workout', 'b')).toBeNull();
  });

  it('keeps an empty serverId, revision and original', async () => {
    const link = linkOf({ serverId: null, revision: null, original: null });
    await setLink('a', link);
    expect(await store.link('ann', 'workout', 'a')).toEqual(link);
  });

  it('is replaced as a whole, and cleared only for its account', async () => {
    await setLink('a', linkOf({ revision: 4 }));
    await setLink('a', linkOf({ serverId: '30' }), 'ben');
    const next = linkOf({ state: 'kept', serverId: null, original: 'x' });
    await setLink('a', next);
    expect(await store.link('ann', 'workout', 'a')).toEqual(next);

    await setLink('a', null);
    expect(await store.link('ann', 'workout', 'a')).toBeNull();
    expect(await store.link('ben', 'workout', 'a')).toMatchObject({
      serverId: '30',
    });
  });

  it('does not touch the row, and the row does not touch the link', async () => {
    await put('a', 'first');
    await setLink('a', linkOf());
    expect(await store.row('workout', 'a')).toMatchObject({
      value: 'first',
      change: 1,
    });
    await put('a', 'second');
    await put('a', null);
    expect(await store.link('ann', 'workout', 'a')).toEqual(linkOf());
  });

  it('is still there after a second open', async () => {
    await setLink('a', linkOf());
    const again = await openStore(db);
    expect(await again.link('ann', 'workout', 'a')).toEqual(linkOf());
  });

  it('keeps the values of the call when the caller goes on changing them', async () => {
    const original = { sets: [1] };
    const change = {
      account: 'ann',
      kind: 'workout' as const,
      id: 'a',
      link: linkOf({ original }),
    };
    const writing = store.write([], [change]);
    original.sets.length = 0;
    change.link.sentChange = 9;
    change.id = 'other';
    await writing;
    expect(await store.link('ann', 'workout', 'a')).toEqual(
      linkOf({ original: { sets: [1] } })
    );
  });

  it('whose original has no JSON is refused with its row', async () => {
    await put('a', 'first');
    await setLink('a', linkOf());
    for (const original of [undefined, new Map([['a', 1]])]) {
      await expect(
        store.write(
          [{ kind: 'workout', id: 'a', value: 'second' }],
          [
            {
              account: 'ann',
              kind: 'workout',
              id: 'a',
              link: linkOf({ original, sentChange: 2 }),
            },
          ]
        )
      ).rejects.toThrow('link of workout a');
    }
    expect(await store.get('workout', 'a')).toBe('first');
    expect(await store.link('ann', 'workout', 'a')).toEqual(linkOf());
  });
});

// Every row is at `change` 2. A tombstone was written once and then deleted.
const TABLE: [
  link: 'none' | Link['state'],
  part: Partial<Link>,
  row: 'exists' | 'tombstone',
  waits: boolean,
][] = [
  ['none', {}, 'exists', true],
  ['none', {}, 'tombstone', false],
  ['sending', { serverId: null, sentChange: 2 }, 'exists', true],
  ['sending', { serverId: null, sentChange: 2 }, 'tombstone', true],
  ['linked', { sentChange: 1 }, 'exists', true],
  ['linked', { sentChange: 2 }, 'exists', false],
  ['linked', { sentChange: 1 }, 'tombstone', true],
  ['linked', { sentChange: 2 }, 'tombstone', true],
  ['deleting', { sentChange: 2 }, 'exists', true],
  ['deleting', { sentChange: 2 }, 'tombstone', true],
  ['kept', { sentChange: 1 }, 'exists', false],
  ['kept', { sentChange: 1, serverId: null }, 'exists', false],
  ['kept', { sentChange: 2 }, 'tombstone', true],
  ['kept', { sentChange: 2, serverId: null }, 'tombstone', false],
];

describe('waiting', () => {
  it.each(TABLE)('link %s %j, row %s: %s', async (state, part, row, waits) => {
    const deleted = row === 'tombstone';
    const link = state === 'none' ? null : linkOf({ ...part, state });
    await put('a', 'first');
    await put('a', deleted ? null : 'second');
    if (link) await setLink('a', link);

    expect(await store.waiting('ann', 'workout')).toEqual(
      waits ? [{ id: 'a', change: 2, deleted, link }] : []
    );
  });

  it('gives another account every row that exists and no tombstone', async () => {
    const existing: string[] = [];
    for (const [index, [state, part, row]] of TABLE.entries()) {
      const id = String.fromCharCode(97 + index);
      await put(id, 'first');
      await put(id, row === 'tombstone' ? null : 'second');
      if (state !== 'none') await setLink(id, linkOf({ ...part, state }));
      if (row === 'exists') existing.push(id);
    }
    expect(await store.waiting('ben', 'workout')).toEqual(
      existing.map((id) => ({ id, change: 2, deleted: false, link: null }))
    );
  });

  it('gives only the asked kind, in the order of the ids', async () => {
    await put('b', 1);
    await put('a', 1);
    await store.write([{ kind: 'routine', id: 'a', value: 1 }]);
    await store.write(
      [],
      [{ account: 'ann', kind: 'routine', id: 'a', link: linkOf() }]
    );
    expect(await waitingIds()).toEqual(['a', 'b']);
    expect(await store.waiting('ann', 'routine')).toEqual([]);
  });

  it('gives a create whose answer was lost, and then was deleted', async () => {
    const link = linkOf({ state: 'sending', serverId: null, sentChange: 1 });
    await put('a', 'first');
    await setLink('a', link);
    await put('a', null);
    expect(await store.waiting('ann', 'workout')).toEqual([
      { id: 'a', change: 2, deleted: true, link },
    ]);
  });

  it('gives an edit that was made while the row was sent', async () => {
    await put('a', 'first');
    await setLink('a', linkOf({ state: 'sending', serverId: null }));
    await put('a', 'second');
    await setLink('a', linkOf({ sentChange: 1 }));
    expect(await store.waiting('ann', 'workout')).toEqual([
      { id: 'a', change: 2, deleted: false, link: linkOf({ sentChange: 1 }) },
    ]);

    await setLink('a', linkOf({ sentChange: 2 }));
    expect(await waitingIds()).toEqual([]);
  });

  it('gives a row again that was written after its confirmed delete', async () => {
    await put('a', 'first');
    await setLink('a', linkOf());
    await put('a', null);
    await setLink('a', null);
    expect(await waitingIds()).toEqual([]);

    await put('a', 'again');
    expect(await store.waiting('ann', 'workout')).toEqual([
      { id: 'a', change: 3, deleted: false, link: null },
    ]);
  });

  it('gives a row whose delete was taken back while it was sent', async () => {
    await put('a', 'first');
    await put('a', null);
    await setLink('a', linkOf({ state: 'deleting', sentChange: 2 }));
    await put('a', 'first');
    await setLink('a', null);
    expect(await store.waiting('ann', 'workout')).toEqual([
      { id: 'a', change: 3, deleted: false, link: null },
    ]);
  });

  it('leaves out a link without a row, which links() has', async () => {
    const change = {
      account: 'ann',
      kind: 'own-exercise' as const,
      id: 'bench-press',
      link: linkOf(),
    };
    await store.write([], [change]);
    expect(await store.waiting('ann', 'own-exercise')).toEqual([]);
    expect(await store.links()).toEqual([change]);
    expect(await store.rows()).toEqual([]);
  });
});

describe('links', () => {
  it('gives those of all accounts', async () => {
    await setLink('a', linkOf(), 'ben');
    await setLink('b', linkOf({ serverId: '18' }));
    await setLink('a', linkOf());
    expect(
      (await store.links()).map(({ account, id }) => [account, id])
    ).toEqual([
      ['ann', 'a'],
      ['ann', 'b'],
      ['ben', 'a'],
    ]);
  });
});

describe('findLink', () => {
  it('finds the routine whose preset is 17', async () => {
    await store.write(
      [{ kind: 'routine', id: 'a', value: 'Push' }],
      [
        { account: 'ann', kind: 'routine', id: 'a', link: linkOf() },
        {
          account: 'ann',
          kind: 'routine',
          id: 'b',
          link: linkOf({ serverId: '170' }),
        },
      ]
    );
    expect(await store.findLink('ann', 'routine', '17')).toEqual({
      id: 'a',
      link: linkOf(),
    });
    expect(await store.findLink('ben', 'routine', '17')).toBeNull();
    expect(await store.findLink('ann', 'workout', '17')).toBeNull();
    expect(await store.findLink('ann', 'routine', '1')).toBeNull();
  });

  it('finds a deleted row, so that it does not come in again', async () => {
    await put('a', 1);
    await setLink('a', linkOf());
    await put('a', null);
    expect(await store.findLink('ann', 'workout', '17')).toMatchObject({
      id: 'a',
    });
  });

  it('gives the first id when two rows are the same on the server', async () => {
    await setLink('b', linkOf());
    await setLink('a', linkOf());
    expect(await store.findLink('ann', 'workout', '17')).toMatchObject({
      id: 'a',
    });
    expect(await store.links()).toHaveLength(2);
  });
});

describe('rows and links in one write', () => {
  const next = {
    account: 'ann',
    kind: 'workout' as const,
    id: 'a',
    link: linkOf({ sentChange: 2, revision: 2 }),
  };

  beforeEach(async () => {
    await put('a', 'first');
    await setLink('a', linkOf());
  });

  const expectOld = async () => {
    expect(await store.rows()).toHaveLength(1);
    expect(await store.row('workout', 'a')).toMatchObject({
      value: 'first',
      change: 1,
    });
    expect(await store.links()).toEqual([{ ...next, link: linkOf() }]);
  };

  it('are both written', async () => {
    const change = { kind: 'workout' as const, id: 'a', value: 'second' };
    expect(await store.write([{ ...change, ifChange: 1 }], [next])).toBe(true);
    expect(await store.get('workout', 'a')).toBe('second');
    expect(await store.link('ann', 'workout', 'a')).toEqual(next.link);
  });

  it('are both left out when an ifChange does not fit', async () => {
    const change = { kind: 'workout' as const, id: 'a', value: 'second' };
    for (const link of [next.link, null]) {
      expect(
        await store.write([{ ...change, ifChange: 7 }], [{ ...next, link }])
      ).toBe(false);
      await expectOld();
    }
  });

  it.each([1, 2, 3])('are both left out when step %i fails', async (step) => {
    const failing = await openStore(failingAt(step));
    await expect(
      failing.write(
        [{ kind: 'workout', id: 'a', value: 'second' }],
        [next, { ...next, id: 'b' }]
      )
    ).rejects.toThrow('disk I/O error');
    await expectOld();
  });

  it('are both left out when clearing the link fails', async () => {
    const failing = await openStore(failingAt(2));
    await expect(
      failing.write(
        [{ kind: 'workout', id: 'a', value: null }],
        [{ ...next, link: null }]
      )
    ).rejects.toThrow('disk I/O error');
    await expectOld();
  });
});

describe('a link that can not be read', () => {
  beforeEach(async () => {
    for (const id of ['a', 'b', 'c']) {
      await put(id, 1);
      await put(id, 2);
      await setLink(id, linkOf({ serverId: `server-${id}` }));
    }
    await damageLink('b');
  });

  it('throws, so nobody takes it for a missing link', async () => {
    await expect(store.link('ann', 'workout', 'b')).rejects.toThrow(
      'link of workout b'
    );
    await expect(store.findLink('ann', 'workout', 'server-b')).rejects.toThrow(
      'link of workout b'
    );
  });

  it('keeps its row back and does not hide the others', async () => {
    expect(await waitingIds()).toEqual(['a', 'c']);
    expect((await store.links()).map(({ id }) => id)).toEqual(['a', 'c']);
    expect(addLog).toHaveBeenCalledWith(
      expect.stringContaining('link of workout b'),
      'ERROR'
    );
  });
});

describe('two stores on one database', () => {
  it('keep only the right rows when one write is refused', async () => {
    const other = await openStore(db);
    const [refused, normal] = await Promise.all([
      store.write([
        { kind: 'workout', id: 'a', value: 1 },
        { kind: 'workout', id: 'b', value: 2, ifChange: 7 },
      ]),
      other.write([
        { kind: 'workout', id: 'c', value: 3 },
        { kind: 'workout', id: 'd', value: 4 },
      ]),
    ]);
    expect([refused, normal]).toEqual([false, true]);
    expect((await store.rows()).map(({ id }) => id)).toEqual(['c', 'd']);
  });

  it('open and read links while a write is refused', async () => {
    const refused = store.write([
      { kind: 'workout', id: 'a', value: 1 },
      { kind: 'workout', id: 'b', value: 2, ifChange: 7 },
    ]);
    const other = await openStore(db);
    expect(await other.links()).toEqual([]);
    expect(await refused).toBe(false);
    expect(
      await other.write(
        [],
        [{ account: 'ann', kind: 'workout', id: 'a', link: linkOf() }]
      )
    ).toBe(true);
    expect(await store.links()).toHaveLength(1);
  });
});
