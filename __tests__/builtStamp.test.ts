import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { dropStale } = require('../scripts/builtStamp.mjs') as {
  dropStale: (assets: string, settings: Record<string, object>) => void;
};

describe('the stamp beside the exercise media', () => {
  let assets: string;
  const at = (file: string) => path.join(assets, file);
  const made = { a: { commit: 'one', size: 400 }, t: { commit: 'one' } };

  /** Builds with `made`, and puts one finished file in each folder. */
  beforeEach(() => {
    assets = fs.mkdtempSync(path.join(os.tmpdir(), 'built-'));
    for (const folder of ['a', 't']) fs.mkdirSync(at(folder));
    dropStale(assets, made);
    fs.writeFileSync(at('a/plank.webp'), 'x');
    fs.writeFileSync(at('t/plank.webp'), 'x');
  });
  afterEach(() => fs.rmSync(assets, { recursive: true, force: true }));

  const kept = () =>
    ['a', 't'].filter((f) => fs.existsSync(at(`${f}/plank.webp`)));

  it('keeps the files when nothing changed', () => {
    dropStale(assets, made);
    expect(kept()).toEqual(['a', 't']);
  });

  it('removes only the files of a changed setting', () => {
    dropStale(assets, { ...made, a: { commit: 'one', size: 999 } });
    expect(kept()).toEqual(['t']);
  });

  it('removes all files of another commit of the dataset', () => {
    dropStale(assets, {
      a: { commit: 'two', size: 400 },
      t: { commit: 'two' },
    });
    expect(kept()).toEqual([]);
  });

  it('removes files that have no stamp', () => {
    fs.rmSync(at('built.json'));
    dropStale(assets, made);
    expect(kept()).toEqual([]);
  });
});
