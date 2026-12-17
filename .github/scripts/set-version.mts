// Makes a pull request branch hold the version that follows the version of its target
// branch, as a commit of its own. It commits and never pushes, so the caller decides when
// the result is published.
//
//   node set-version.mts <scope>           set the version (needs BOT_NAME and BOT_EMAIL)
//   node set-version.mts --check <scope>   only fail when the branch holds another version
//
// BASE_REF names the target branch as this clone knows it. Run inside the repository.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  baseRefOf,
  botOf,
  git,
  gitSucceeds,
  identity,
  type Bot,
  type Environment,
} from './git.mts';
import {
  highestVersion,
  nextVersion,
  parseManifest,
  parseScope,
  type Scope,
} from './release-rules.mts';

const FILES = ['package.json', 'package-lock.json'];

const USAGE = 'usage: set-version.mts [--check] <revision|minor|major>';

/** What setVersion works on: a repository, its target branch, the scope, and the bot. */
export interface VersionChange {
  readonly repo: string;
  readonly baseRef: string;
  readonly scope: Scope;
  readonly bot: Bot;
}

/** What setVersion did: the version the branch holds, and whether that took a commit. */
export interface VersionSet {
  readonly version: string;
  readonly committed: boolean;
}

// The version a pull request is raised from: the higher of the package version on the
// target branch and the highest release tag vX.Y.Z that branch holds. Both are read because
// either can be behind: a version that was never released must not be lowered by an older
// tag, and a tag must not be reused when the package file was left behind.
function baseVersion(repo: string, baseRef: string): string {
  const manifest = parseManifest(
    git(repo, ['show', `${baseRef}:package.json`]),
  );
  const tags = git(repo, ['tag', '--list', 'v*', '--merged', baseRef]).split(
    '\n',
  );
  return highestVersion([manifest.version, ...tags.map(tag => tag.slice(1))]);
}

/** The version the branch must hold: the one that follows the version of its target. */
export function wantedVersion(
  repo: string,
  baseRef: string,
  scope: Scope,
): string {
  return nextVersion(baseVersion(repo, baseRef), scope);
}

function currentVersion(repo: string): string {
  return parseManifest(readFileSync(join(repo, 'package.json'), 'utf8'))
    .version;
}

// Writes the version into both package files. npm owns their format, so npm writes them.
function writeVersion(repo: string, version: string): void {
  const options = [
    '--no-git-tag-version',
    '--allow-same-version',
    '--ignore-scripts',
  ];
  execFileSync('npm', ['version', version, ...options], {
    cwd: repo,
    stdio: 'ignore',
  });
}

/** Sets the version in both package files and commits them as the bot. */
export function setVersion({
  repo,
  baseRef,
  scope,
  bot,
}: VersionChange): VersionSet {
  const author = identity(bot);
  const version = wantedVersion(repo, baseRef, scope);
  writeVersion(repo, version);
  git(repo, ['add', ...FILES]);
  if (gitSucceeds(repo, ['diff', '--cached', '--quiet', '--', ...FILES])) {
    return { version, committed: false };
  }
  // Two -m options make the trailer its own paragraph, which is where git looks for one.
  // The trailer is how the rebuild of a branch finds this commit and leaves it out.
  git(
    repo,
    ['-c', 'commit.gpgsign=false', 'commit', '-q', '--no-verify']
      .concat(['-m', `Set version to ${version}`, '-m', 'Version-Commit: true'])
      .concat(['--', ...FILES]),
    author,
  );
  return { version, committed: true };
}

// Fails when the branch holds another version than the one it must hold.
function checkVersion(repo: string, baseRef: string, scope: Scope): string {
  const wanted = wantedVersion(repo, baseRef, scope);
  const have = currentVersion(repo);
  if (have !== wanted) {
    throw new Error(
      `package.json and package-lock.json must hold version ${wanted} ` +
        `(change_scope is ${scope}); the branch holds ${have}. ` +
        `Run: npm version ${wanted} --no-git-tag-version`,
    );
  }
  return `version: ${wanted}`;
}

// The scope the command line names.
function scopeOf(text?: string): Scope {
  if (text === undefined) {
    throw new Error(USAGE);
  }
  return parseScope(text);
}

/** Does what the command line asks, in the repository at `repo`. Returns the line to print. */
export function main(
  args: readonly string[],
  environment: Environment,
  repo: string,
): string {
  const [first, second] = args;
  const baseRef = baseRefOf(environment);
  if (first === '--check') {
    return checkVersion(repo, baseRef, scopeOf(second));
  }
  const scope = scopeOf(first);
  const bot = botOf(environment);
  const result = setVersion({ repo, baseRef, scope, bot });
  return `version: ${result.version} (${result.committed ? 'committed' : 'unchanged'})`;
}

if (import.meta.main) {
  try {
    console.log(main(process.argv.slice(2), process.env, process.cwd()));
  } catch (caught) {
    if (!(caught instanceof Error)) {
      throw caught;
    }
    console.error(`set-version: ${caught.message}`);
    process.exitCode = 1;
  }
}
