import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
  highestVersion,
  majorRuntimeUpdates,
  nextVersion,
  parseManifest,
  parseScope,
  publishTag,
  readChangeScope,
  unpublishedPredecessor,
  type Manifest,
} from '../../.github/scripts/release-rules.mts';

const MISSING =
  'change_scope: missing. Add one line to the description: ' +
  '"change_scope: revision", "change_scope: minor" or "change_scope: major".';

describe('readChangeScope', () => {
  it('reads each allowed value', () => {
    assert.equal(readChangeScope('change_scope: revision'), 'revision');
    assert.equal(readChangeScope('change_scope: minor'), 'minor');
    assert.equal(readChangeScope('change_scope: major'), 'major');
  });

  it('reads the line among other text, with CRLF line ends', () => {
    const body = '## What changes\r\nA fix.\r\n\r\nchange_scope: minor  \r\n';

    assert.equal(readChangeScope(body), 'minor');
  });

  it('ignores the field inside comments and code blocks', () => {
    const body = [
      '<!--',
      'change_scope: revision   a fix',
      '-->',
      '```',
      'change_scope: major',
      '```',
      'change_scope: minor',
    ].join('\n');

    assert.equal(readChangeScope(body), 'minor');
  });

  it('refuses a description without the field', () => {
    assert.throws(() => readChangeScope('A fix.'), { message: MISSING });
  });

  it('refuses the empty template line', () => {
    assert.throws(() => readChangeScope('change_scope:'), {
      message: 'change_scope: "" is not valid. Use revision, minor or major.',
    });
  });

  it('refuses an unknown value', () => {
    assert.throws(() => readChangeScope('change_scope: patch'), {
      message:
        'change_scope: "patch" is not valid. Use revision, minor or major.',
    });
  });

  it('refuses the field given twice', () => {
    const body = 'change_scope: minor\nchange_scope: revision';

    assert.throws(() => readChangeScope(body), {
      message: 'change_scope: given 2 times. Give it once.',
    });
  });

  it('uses the default only when the field is missing', () => {
    assert.equal(readChangeScope('Bump x', 'revision'), 'revision');
    assert.equal(readChangeScope('change_scope: minor', 'revision'), 'minor');
  });

  it.each([['anything'], ['']])(
    'refuses a description without the field when the default is "%s"',
    defaultScope => {
      assert.throws(() => readChangeScope('Bump x', defaultScope), {
        message: MISSING,
      });
    },
  );
});

describe('parseScope', () => {
  it.each([['revision'], ['minor'], ['major']] as const)('reads %s', scope => {
    assert.equal(parseScope(scope), scope);
  });

  it('refuses an unknown scope', () => {
    assert.throws(() => parseScope('patch'), {
      message: 'scope "patch" is not revision, minor or major',
    });
  });
});

describe('nextVersion', () => {
  it('raises the part the scope names and resets the parts after it', () => {
    assert.equal(nextVersion('3.1.4', 'revision'), '3.1.5');
    assert.equal(nextVersion('3.1.4', 'minor'), '3.2.0');
    assert.equal(nextVersion('3.1.4', 'major'), '4.0.0');
    assert.equal(nextVersion('0.9.9', 'revision'), '0.9.10');
  });

  it.each([
    ['two parts', '3.1'],
    ['four parts', '3.1.4.1'],
    ['a suffix', '3.1.4-rc.1'],
    ['a part with a zero in front', '3.01.4'],
    ['a part that is not a number', '3.x.4'],
    ['a part too large to count with', '3.1.99999999999999999999'],
    ['no text', ''],
  ])('refuses a version with %s', (_what, version) => {
    assert.throws(() => nextVersion(version, 'minor'), {
      message: `version "${version}" is not X.Y.Z`,
    });
  });
});

describe('highestVersion', () => {
  it('compares each part as a number', () => {
    assert.equal(highestVersion(['0.9.0', '0.10.0', '0.2.30']), '0.10.0');
    assert.equal(highestVersion(['1.2.9', '1.2.10', '1.2.3']), '1.2.10');
    assert.equal(highestVersion(['2.0.0', '10.0.0', '9.9.9']), '10.0.0');
  });

  it('skips anything that is not X.Y.Z and falls back to 0.0.0', () => {
    assert.equal(highestVersion(['3.1.4-rc.1', 'next', '3.1.3']), '3.1.3');
    assert.equal(highestVersion([]), '0.0.0');
  });
});

// A package.json as it is on disk: what the rules read, and more.
interface PackageFile {
  readonly version?: string;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
}

function manifest(file: PackageFile): Manifest {
  return parseManifest(JSON.stringify({ version: '1.0.0', ...file }));
}

describe('parseManifest', () => {
  it('reads the version and the runtime dependencies, and lets the rest pass', () => {
    const text = JSON.stringify({
      name: 'sample',
      version: '1.2.3',
      dependencies: { one: '^1.0.0' },
      devDependencies: { two: '2.0.0' },
    });

    assert.deepEqual(parseManifest(text), {
      version: '1.2.3',
      dependencies: { one: '^1.0.0' },
    });
  });

  it('refuses a package.json without a version', () => {
    assert.throws(() => parseManifest('{}'), {
      message:
        'package.json is not valid:\n' +
        '  version: Invalid input: expected string, received undefined',
    });
  });
});

describe('majorRuntimeUpdates', () => {
  const base: PackageFile = {
    dependencies: { async: '^3.2.6', doublescore: '^1.0.2' },
    devDependencies: { vitest: '^3.1.3' },
  };

  it('names a runtime dependency whose major version changes', () => {
    const head = {
      ...base,
      dependencies: { async: '^4.0.0', doublescore: '^1.0.2' },
    };

    assert.deepEqual(majorRuntimeUpdates(manifest(base), manifest(head)), [
      'async',
    ]);
  });

  it('names a runtime dependency that is added or removed', () => {
    const head = { ...base, dependencies: { async: '^3.2.6', other: '1.0.0' } };

    assert.deepEqual(majorRuntimeUpdates(manifest(base), manifest(head)), [
      'doublescore',
      'other',
    ]);
  });

  it('names nothing for a minor or revision update of a runtime dependency', () => {
    const head = {
      ...base,
      dependencies: { async: '^3.9.0', doublescore: '~1.0.3' },
    };

    assert.deepEqual(majorRuntimeUpdates(manifest(base), manifest(head)), []);
  });

  it('names nothing for any update of a development dependency', () => {
    const head = {
      ...base,
      devDependencies: { vitest: '^9.0.0', eslint: '^10.0.0' },
    };

    assert.deepEqual(majorRuntimeUpdates(manifest(base), manifest(head)), []);
  });

  it('reads a package without runtime dependencies', () => {
    assert.deepEqual(majorRuntimeUpdates(manifest({}), manifest({})), []);
  });

  it('names a peer dependency whose range changes at all, or that is added or removed', () => {
    const peers = {
      peerDependencies: { wide: '^3.25.1 || ^4.0.0', same: '^1.0.0', old: '2' },
    };
    const head = {
      peerDependencies: {
        wide: '^3.25.1 || ^4.0.0 || ^5.0.0',
        same: '^1.0.0',
        new: '1',
      },
    };

    assert.deepEqual(majorRuntimeUpdates(manifest(peers), manifest(head)), [
      'new',
      'old',
      'wide',
    ]);
  });

  it('names a dependency once when it moves to the peer dependencies', () => {
    const head = {
      dependencies: { async: '^3.2.6' },
      peerDependencies: { doublescore: '^1.0.2' },
    };

    assert.deepEqual(majorRuntimeUpdates(manifest(base), manifest(head)), [
      'doublescore',
    ]);
  });
});

describe('publishTag', () => {
  it('is latest for a version above the latest on npm', () => {
    assert.equal(publishTag('4.1.13', '4.1.12'), 'latest');
    assert.equal(publishTag('4.2.0', '4.1.12'), 'latest');
    assert.equal(publishTag('5.0.0', '4.10.3'), 'latest');
  });

  it('is previous for a version below the latest on npm, so latest stays where it is', () => {
    assert.equal(publishTag('4.1.12', '4.1.13'), 'previous');
    assert.equal(publishTag('4.9.0', '4.10.0'), 'previous');
    assert.equal(publishTag('3.2.7', '4.1.11'), 'previous');
  });

  it('throws for a version that is not X.Y.Z, or the same as the latest', () => {
    assert.throws(() => publishTag('4.1', '4.1.11'), /"4.1" is not X.Y.Z/u);
    assert.throws(
      () => publishTag('4.1.12', 'latest'),
      /"latest" is not X.Y.Z/u,
    );
    assert.throws(
      () => publishTag('4.1.11', '4.1.11'),
      /4.1.11 is already on npm/u,
    );
  });
});

describe('unpublishedPredecessor', () => {
  it('is undefined when the version below this one is on npm', () => {
    assert.equal(
      unpublishedPredecessor(
        '4.1.13',
        ['4.1.11', '4.1.12', '4.1.13', '4.1.14'],
        ['4.1.11', '4.1.12'],
      ),
      undefined,
    );
  });

  it('is the version below this one when it has a tag but is not on npm yet', () => {
    assert.equal(
      unpublishedPredecessor(
        '4.1.13',
        ['4.1.11', '4.1.12', '4.1.13'],
        ['4.1.11'],
      ),
      '4.1.12',
    );
    assert.equal(
      unpublishedPredecessor(
        '5.0.0',
        ['4.1.12', '4.10.0', '5.0.0'],
        ['4.1.12'],
      ),
      '4.10.0',
    );
  });

  it('is undefined for the first version, and skips tags that are not X.Y.Z', () => {
    assert.equal(unpublishedPredecessor('1.0.0', ['1.0.0'], []), undefined);
    assert.equal(
      unpublishedPredecessor(
        '4.1.13',
        ['4.1.12', '4.1.13-rc.1', '4.1.13'],
        ['4.1.12'],
      ),
      undefined,
    );
  });
});
