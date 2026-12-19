import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'vitest';
import { git } from '../../.github/scripts/git.mts';
import { parseManifest } from '../../.github/scripts/release-rules.mts';
import {
  main,
  setVersion,
  wantedVersion,
} from '../../.github/scripts/set-version.mts';
import { BOT, commitAll, makeRepo, removeRepo, write } from './repo.mts';

const CHANGE_LOG = 'CHANGELOG.md';
const HISTORY = 'site/pages/overview/history.md';

// The change log entries and the day that every call of setVersion here gets.
const RELEASE = { entries: ['Fixed: a.'], today: '2026-01-02' };

// The version a package file holds. The lock file names it the same way.
function versionIn(repo: string, file: string): string {
  return parseManifest(readFileSync(join(repo, file), 'utf8')).version;
}

describe('setVersion', () => {
  let repo = '';

  beforeEach(() => {
    repo = makeRepo('1.2.3');
    git(repo, ['checkout', '-q', '-b', 'change']);
    write(repo, 'a.txt', 'a\n');
    commitAll(repo, 'Add a');
  });

  afterEach(() => {
    removeRepo(repo);
  });

  it('commits the next version as the bot, in both package files', () => {
    const result = setVersion({
      repo,
      baseRef: 'main',
      scope: 'minor',
      bot: BOT,
      ...RELEASE,
    });

    assert.deepEqual(result, { version: '1.3.0', committed: true });
    assert.equal(versionIn(repo, 'package.json'), '1.3.0');
    assert.equal(versionIn(repo, 'package-lock.json'), '1.3.0');
    assert.equal(
      git(repo, [
        'log',
        '-1',
        '--format=%an <%ae>|%s|%(trailers:key=Version-Commit)',
      ]),
      'release[bot] <release[bot]@example.com>|Set version to 1.3.0|Version-Commit: true',
    );
    assert.equal(git(repo, ['status', '--porcelain']), '');
  });

  it('commits nothing when the branch already holds that version', () => {
    setVersion({
      repo,
      baseRef: 'main',
      scope: 'revision',
      bot: BOT,
      ...RELEASE,
    });
    const before = git(repo, ['rev-parse', 'HEAD']);

    const result = setVersion({
      repo,
      baseRef: 'main',
      scope: 'revision',
      bot: BOT,
      ...RELEASE,
    });

    assert.deepEqual(result, { version: '1.2.4', committed: false });
    assert.equal(git(repo, ['rev-parse', 'HEAD']), before);
  });

  it('writes the release into both change logs, in the commit of the version', () => {
    setVersion({ repo, baseRef: 'main', scope: 'minor', bot: BOT, ...RELEASE });

    const section = '## 1.3.0 - 2026-01-02\n\n- Fixed: a.\n';
    assert.equal(
      readFileSync(join(repo, CHANGE_LOG), 'utf8'),
      `# Change log\n\n${section}`,
    );
    assert.equal(readFileSync(join(repo, HISTORY), 'utf8'), section);
    assert.deepEqual(
      git(repo, ['show', '--name-only', '--format=', 'HEAD']).split('\n'),
      [CHANGE_LOG, 'package-lock.json', 'package.json', HISTORY],
    );
    assert.equal(git(repo, ['status', '--porcelain']), '');
  });

  it('puts the release above the releases the change logs already have', () => {
    const older = '## 1.2.3 - 2025-12-01\n\n- Fixed: c.\n';
    mkdirSync(dirname(join(repo, HISTORY)), { recursive: true });
    write(repo, CHANGE_LOG, `# Change log\n\n${older}`);
    write(repo, HISTORY, older);
    commitAll(repo, 'Change logs');

    setVersion({ repo, baseRef: 'main', scope: 'minor', bot: BOT, ...RELEASE });

    const section = '## 1.3.0 - 2026-01-02\n\n- Fixed: a.\n';
    assert.equal(
      readFileSync(join(repo, CHANGE_LOG), 'utf8'),
      `# Change log\n\n${section}\n${older}`,
    );
    assert.equal(
      readFileSync(join(repo, HISTORY), 'utf8'),
      `${section}\n${older}`,
    );
  });

  it('replaces the entries of its release when they change, in a new commit', () => {
    setVersion({ repo, baseRef: 'main', scope: 'minor', bot: BOT, ...RELEASE });

    const result = setVersion({
      repo,
      baseRef: 'main',
      scope: 'minor',
      bot: BOT,
      entries: ['Fixed: b.', 'Added: c.'],
      today: '2026-01-03',
    });

    assert.deepEqual(result, { version: '1.3.0', committed: true });
    assert.equal(
      readFileSync(join(repo, HISTORY), 'utf8'),
      '## 1.3.0 - 2026-01-03\n\n- Fixed: b.\n- Added: c.\n',
    );
  });
});

describe('wantedVersion', () => {
  let repo = '';

  beforeEach(() => {
    repo = makeRepo('1.2.3');
  });

  afterEach(() => {
    removeRepo(repo);
  });

  it('counts from the package version of the target branch', () => {
    assert.equal(wantedVersion(repo, 'main', 'major'), '2.0.0');
  });

  it('counts from a release tag that is higher than the package version', () => {
    git(repo, ['tag', 'v1.4.0']);
    git(repo, ['tag', 'v9.0.0-rc.1']);

    assert.equal(wantedVersion(repo, 'main', 'revision'), '1.4.1');
  });

  it('leaves out a tag that the target branch does not hold', () => {
    git(repo, ['checkout', '-q', '-b', 'other']);
    write(repo, 'b.txt', 'b\n');
    commitAll(repo, 'Add b');
    git(repo, ['tag', 'v5.0.0']);

    assert.equal(wantedVersion(repo, 'main', 'revision'), '1.2.4');
  });
});

describe('set-version command line', () => {
  const env = {
    BASE_REF: 'main',
    BOT_NAME: BOT.name,
    BOT_EMAIL: BOT.email,
    BODY: '## Change log\n- Fixed: a.\n',
  };
  const now = new Date('2026-01-02T23:59:59Z');
  let repo = '';

  beforeEach(() => {
    repo = makeRepo('1.2.3');
    git(repo, ['checkout', '-q', '-b', 'change']);
    write(repo, 'a.txt', 'a\n');
    commitAll(repo, 'Add a');
  });

  afterEach(() => {
    removeRepo(repo);
  });

  it('sets the version, and says when there was nothing to change', () => {
    assert.equal(
      main(['minor'], env, { repo, now }),
      'version: 1.3.0 (committed)',
    );
    assert.equal(
      main(['minor'], env, { repo, now }),
      'version: 1.3.0 (unchanged)',
    );
  });

  it('writes the entries of the description under the day of the call, in UTC', () => {
    main(['minor'], env, { repo, now });

    assert.equal(
      readFileSync(join(repo, HISTORY), 'utf8'),
      '## 1.3.0 - 2026-01-02\n\n- Fixed: a.\n',
    );
  });

  it('writes the default entry for a description without a change log', () => {
    const dependencyBot = {
      ...env,
      BODY: 'Bumps a from 1 to 2.',
      DEFAULT_ENTRY: 'Internal: Bump a from 1 to 2',
    };

    main(['revision'], dependencyBot, { repo, now });

    assert.equal(
      readFileSync(join(repo, HISTORY), 'utf8'),
      '## 1.2.4 - 2026-01-02\n\n- Internal: Bump a from 1 to 2\n',
    );
  });

  it.each([[['minor']], [['--check', 'minor']]])(
    'with %j, refuses a description without a change log, and changes nothing',
    args => {
      const before = git(repo, ['rev-parse', 'HEAD']);

      assert.throws(
        () => main(args, { ...env, BODY: 'A fix.' }, { repo, now }),
        {
          message: /^Change log: missing\. Add a section "## Change log"/u,
        },
      );
      assert.equal(git(repo, ['rev-parse', 'HEAD']), before);
      assert.equal(git(repo, ['status', '--porcelain']), '');
    },
  );

  it('refuses to set the version without the identity of the bot', () => {
    assert.throws(
      () =>
        main(['minor'], { BASE_REF: 'main', BODY: env.BODY }, { repo, now }),
      /BOT_NAME and BOT_EMAIL are required/,
    );
  });

  it('with --check, fails while the branch holds another version', () => {
    assert.throws(
      () => main(['--check', 'minor'], env, { repo, now }),
      /must hold version 1\.3\.0 \(change_scope is minor\); the branch holds 1\.2\.3/,
    );
  });

  it('with --check, fails while a change log lacks the release, and shows it', () => {
    main(['minor'], env, { repo, now });
    write(repo, CHANGE_LOG, '# Change log\n');

    assert.throws(() => main(['--check', 'minor'], env, { repo, now }), {
      message:
        'CHANGELOG.md must hold this as its newest release, under the day of the change:\n' +
        '## 1.3.0 - <yyyy-mm-dd>\n\n- Fixed: a.',
    });
  });

  it('with --check, passes once the branch holds the version', () => {
    main(['minor'], env, { repo, now });
    assert.equal(
      main(['--check', 'minor'], env, { repo, now }),
      'version: 1.3.0',
    );
  });

  it.each([
    ['without a scope', []],
    ['with --check and no scope', ['--check']],
  ])('refuses a command line %s, and says how it is used', (_what, args) => {
    assert.throws(() => main(args, env, { repo, now }), {
      message: 'usage: set-version.mts [--check] <revision|minor|major>',
    });
  });

  it.each([[['patch']], [['--check', 'patch']]])(
    'refuses the unknown scope of %j',
    args => {
      assert.throws(() => main(args, env, { repo, now }), {
        message: 'scope "patch" is not revision, minor or major',
      });
    },
  );

  it('refuses a target branch that is set and empty', () => {
    assert.throws(
      () => main(['minor'], { ...env, BASE_REF: '' }, { repo, now }),
      {
        message:
          'BASE_REF is not valid. Name the target branch as this clone knows it, ' +
          'or leave BASE_REF out for origin/main.',
      },
    );
  });

  it('counts from origin/main when no target branch is named', () => {
    git(repo, ['update-ref', 'refs/remotes/origin/main', 'main']);
    assert.throws(
      () => main(['--check', 'revision'], { BODY: env.BODY }, { repo, now }),
      /must hold version 1\.2\.4/,
    );
  });
});
