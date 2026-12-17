import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, sep } from 'node:path';
import { describe, it } from 'vitest';
import { scratchIn } from '../../.github/scripts/scratch.mts';

const scratch = scratchIn(tmpdir());

describe('a scratch folder', () => {
  it('is new and empty, inside the one folder that holds them all', () => {
    const first = scratch.make();
    const second = scratch.make();

    assert.notEqual(first, second);
    assert.deepEqual(readdirSync(first), []);
    assert.equal(basename(dirname(first)), 'asc-scratch');
    assert.equal(dirname(second), dirname(first));

    scratch.remove(first);
    scratch.remove(second);
  });

  it('is removed with everything in it', () => {
    const folder = scratch.make();
    mkdirSync(join(folder, 'inner'));
    writeFileSync(join(folder, 'inner', 'file'), 'text');

    scratch.remove(folder);

    assert.equal(existsSync(folder), false);
  });

  it('that is already gone is removed without an error', () => {
    const folder = scratch.make();
    scratch.remove(folder);

    scratch.remove(folder);

    assert.equal(existsSync(folder), false);
  });
});

describe('removing a folder that is not a scratch folder', () => {
  it('refuses the folder that holds the scratch folders', () => {
    const folder = scratch.make();
    const base = dirname(folder);

    assert.throws(
      () => {
        scratch.remove(base);
      },
      {
        message: `Refusing to remove ${base}: only a folder directly inside ${base} is a scratch folder.`,
      },
    );
    assert.equal(existsSync(folder), true);

    scratch.remove(folder);
  });

  it('refuses a path that leaves a scratch folder with ..', () => {
    const folder = scratch.make();
    const base = dirname(folder);

    assert.throws(
      () => {
        scratch.remove(`${folder}${sep}..`);
      },
      {
        message: `Refusing to remove ${base}: only a folder directly inside ${base} is a scratch folder.`,
      },
    );
    assert.equal(existsSync(folder), true);

    scratch.remove(folder);
  });

  it('refuses a folder inside a scratch folder', () => {
    const folder = scratch.make();
    const base = dirname(folder);
    const inner = join(folder, 'inner');
    mkdirSync(inner);

    assert.throws(
      () => {
        scratch.remove(inner);
      },
      {
        message: `Refusing to remove ${inner}: only a folder directly inside ${base} is a scratch folder.`,
      },
    );
    assert.equal(existsSync(inner), true);

    scratch.remove(folder);
  });

  it('refuses an empty path', () => {
    assert.throws(
      () => {
        scratch.remove('');
      },
      {
        message:
          'The path of the scratch folder to remove is empty. Pass the path that make returned.',
      },
    );
  });
});

describe('the folder that holds the scratch folders', () => {
  it('is refused when the folder for temporary files has an empty path', () => {
    assert.throws(() => scratchIn('').make(), {
      message:
        'The path of the folder for temporary files is empty. Pass the folder of the ' +
        'operating system for temporary files.',
    });
  });

  it('is refused directly below the root of the file system', () => {
    assert.throws(() => scratchIn(sep).make(), {
      message:
        `${sep}asc-scratch cannot hold scratch folders: it is less than 2 levels ` +
        'below the root of the file system. Use a deeper folder for temporary files.',
    });
  });

  it('is refused when a link stands in its place', () => {
    const temporary = scratch.make();
    const elsewhere = scratch.make();
    const link = join(temporary, 'asc-scratch');
    symlinkSync(elsewhere, link);

    assert.throws(() => scratchIn(temporary).make(), {
      message: `${link} cannot hold scratch folders: it is a link to ${elsewhere}. Remove the link.`,
    });
    assert.deepEqual(readdirSync(elsewhere), []);

    scratch.remove(temporary);
    scratch.remove(elsewhere);
  });
});
