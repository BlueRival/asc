// Rebuilds every open pull request of a repository on the tip of its target branch and
// pushes the result, so each one looks as if it had been started from the tip. The checks
// of the pull request then set its version again.
//
//   node rebuild-open-pull-requests.mts <owner/repo> <target branch>
//
// Run inside a full clone whose origin can be pushed to, with GH_TOKEN, BOT_NAME and
// BOT_EMAIL set. The git work is in rebuild-branch.mts, which is tested on its own.

import { execFileSync } from 'node:child_process';
import { z } from 'zod';
import { botOf, git, gitSucceeds, type Bot, type Environment } from './git.mts';
import { parseWith } from './parse.mts';
import { rebuildBranch } from './rebuild-branch.mts';

const USAGE =
  'usage: rebuild-open-pull-requests.mts <owner/repo> <target branch>';

// Generous: no name of a repository or of a branch comes near it.
const MAX_NAME_LENGTH = 1000;

const nameSchema = z.string().min(1).max(MAX_NAME_LENGTH);

// The command line: the repository on GitHub, and the target branch.
const argumentsSchema = z.tuple([nameSchema, nameSchema]);

// The most pull requests that are asked for, and so the most that are rebuilt in one run.
const MOST_PULL_REQUESTS = 200;

// What `gh pr list` is asked to print for each pull request.
const pullRequestSchema = z
  .strictObject({
    number: z.int().min(1),
    headRefName: nameSchema,
    isCrossRepository: z.boolean(),
  })
  .readonly();

const pullRequestsSchema = z
  .array(pullRequestSchema)
  .max(MOST_PULL_REQUESTS)
  .readonly();

/** One open pull request, as far as the rebuild needs it. */
export type PullRequest = z.infer<typeof pullRequestSchema>;

// One open pull request, and what it takes to rebuild it.
interface Job {
  /** The clone the git work is done in. */
  readonly repo: string;
  /** The repository on GitHub, as owner/repo. */
  readonly repository: string;
  /** The target branch. */
  readonly base: string;
  readonly bot: Bot;
  readonly pullRequest: PullRequest;
}

// A pull request that a person has to rebuild, and why.
interface Question {
  readonly repository: string;
  readonly base: string;
  readonly number: number;
  readonly reason: string;
}

function gh(args: readonly string[]): string {
  return execFileSync('gh', args, { encoding: 'utf8' });
}

/** The pull requests that `gh pr list` printed. Throws when the text is not what was asked for. */
export function parsePullRequests(printed: string): readonly PullRequest[] {
  return parseWith(
    pullRequestsSchema,
    JSON.parse(printed),
    'gh pr list did not print the pull requests as expected',
  );
}

function openPullRequests(
  repository: string,
  base: string,
): readonly PullRequest[] {
  const filter = ['--repo', repository, '--base', base, '--state', 'open'];
  const limit = ['--limit', String(MOST_PULL_REQUESTS)];
  const fields = ['--json', 'number,headRefName,isCrossRepository'];
  return parsePullRequests(gh(['pr', 'list', ...filter, ...limit, ...fields]));
}

// The lease makes the push fail, and not overwrite, when the author pushed meanwhile.
// Their push starts the checks, which sets things right.
function push(repo: string, branch: string, before: string): string {
  const ref = `refs/heads/${branch}`;
  const pushed = gitSucceeds(repo, [
    'push',
    '--quiet',
    `--force-with-lease=${ref}:${before}`,
    'origin',
    `${ref}:${ref}`,
  ]);
  return pushed ? 'pushed' : 'changed while it was rebuilt; left as it is';
}

function askTheAuthor({ repository, base, number, reason }: Question): void {
  const body =
    `\`${base}\` moved and this branch could not be rebuilt on it automatically: ` +
    `${reason}. Merge \`${base}\` into this branch locally, resolve it there, and push. ` +
    'The checks then set the version again.';
  gh(['pr', 'comment', String(number), '--repo', repository, '--body', body]);
}

function rebuildOne({ repo, repository, base, bot, pullRequest }: Job): string {
  const branch = pullRequest.headRefName;
  // The bot cannot push to a fork. There the version check asks the author instead.
  if (pullRequest.isCrossRepository) {
    return 'from a fork, skipped';
  }
  git(repo, [
    'fetch',
    '--quiet',
    'origin',
    `+refs/heads/${branch}:refs/heads/${branch}`,
  ]);
  const before = git(repo, ['rev-parse', `refs/heads/${branch}`]);
  const result = rebuildBranch({ repo, branch, onto: `origin/${base}`, bot });
  if (result.status === 'needs hands') {
    askTheAuthor({
      repository,
      base,
      number: pullRequest.number,
      reason: result.reason,
    });
    return `needs hands: ${result.reason}`;
  }
  return result.status === 'rebuilt'
    ? `rebuilt, ${push(repo, branch, before)}`
    : result.status;
}

// Rebuilds one pull request and prints what came of it. One pull request that fails must
// be seen, and must not stop the others: its failure is printed, and the answer is false.
function handled(job: Job): boolean {
  const { pullRequest } = job;
  const label = `#${String(pullRequest.number)} (${pullRequest.headRefName})`;
  try {
    console.log(`${label}: ${rebuildOne(job)}`);
    return true;
  } catch (caught) {
    if (!(caught instanceof Error)) {
      throw caught;
    }
    console.log(`::error::${label}: ${caught.message}`);
    return false;
  }
}

function main(args: readonly string[], environment: Environment): void {
  const parsed = argumentsSchema.safeParse(args);
  if (!parsed.success) {
    throw new Error(USAGE);
  }
  const [repository, base] = parsed.data;
  const repo = process.cwd();
  const bot = botOf(environment);
  git(repo, [
    'fetch',
    '--quiet',
    'origin',
    `+refs/heads/${base}:refs/remotes/origin/${base}`,
  ]);
  let failures = 0;
  for (const pullRequest of openPullRequests(repository, base)) {
    if (!handled({ repo, repository, base, bot, pullRequest })) {
      failures += 1;
    }
  }
  if (failures > 0) {
    throw new Error(`${String(failures)} pull request(s) could not be handled`);
  }
}

if (import.meta.main) {
  try {
    main(process.argv.slice(2), process.env);
  } catch (caught) {
    if (!(caught instanceof Error)) {
      throw caught;
    }
    console.error(`rebuild-open-pull-requests: ${caught.message}`);
    process.exitCode = 1;
  }
}
