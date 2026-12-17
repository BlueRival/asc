import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'vitest';
import { git } from '../../.github/scripts/git.mts';
import { parseManifest } from '../../.github/scripts/release-rules.mts';
import {
  main,
  setVersion,
  wantedVersion,
} from '../../.github/scripts/set-version.mts';
import { BOT, commitAll, makeRepo, removeRepo, write } from './repo.mts';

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
    setVersion({ repo, baseRef: 'main', scope: 'revision', bot: BOT });
    const before = git(repo, ['rev-parse', 'HEAD']);

    const result = setVersion({
      repo,
      baseRef: 'main',
      scope: 'revision',
      bot: BOT,
    });

    assert.deepEqual(result, { version: '1.2.4', committed: false });
    assert.equal(git(repo, ['rev-parse', 'HEAD']), before);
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
  const env = { BASE_REF: 'main', BOT_NAME: BOT.name, BOT_EMAIL: BOT.email };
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
    assert.equal(main(['minor'], env, repo), 'version: 1.3.0 (committed)');
    assert.equal(main(['minor'], env, repo), 'version: 1.3.0 (unchanged)');
  });

  it('refuses to set the version without the identity of the bot', () => {
    assert.throws(
      () => main(['minor'], { BASE_REF: 'main' }, repo),
      /BOT_NAME and BOT_EMAIL are required/,
    );
  });

  it('with --check, fails while the branch holds another version', () => {
    assert.throws(
      () => main(['--check', 'minor'], env, repo),
      /must hold version 1\.3\.0 \(change_scope is minor\); the branch holds 1\.2\.3/,
    );
  });

  it('with --check, passes once the branch holds the version', () => {
    main(['minor'], env, repo);
    assert.equal(main(['--check', 'minor'], env, repo), 'version: 1.3.0');
  });

  it.each([
    ['without a scope', []],
    ['with --check and no scope', ['--check']],
  ])('refuses a command line %s, and says how it is used', (_what, args) => {
    assert.throws(() => main(args, env, repo), {
      message: 'usage: set-version.mts [--check] <revision|minor|major>',
    });
  });

  it.each([[['patch']], [['--check', 'patch']]])(
    'refuses the unknown scope of %j',
    args => {
      assert.throws(() => main(args, env, repo), {
        message: 'scope "patch" is not revision, minor or major',
      });
    },
  );

  it('refuses a target branch that is set and empty', () => {
    assert.throws(() => main(['minor'], { ...env, BASE_REF: '' }, repo), {
      message:
        'BASE_REF is not valid. Name the target branch as this clone knows it, ' +
        'or leave BASE_REF out for origin/main.',
    });
  });

  it('counts from origin/main when no target branch is named', () => {
    git(repo, ['update-ref', 'refs/remotes/origin/main', 'main']);
    assert.throws(
      () => main(['--check', 'revision'], {}, repo),
      /must hold version 1\.2\.4/,
    );
  });
});
