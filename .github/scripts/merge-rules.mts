// When the release queue may merge a pull request: when every check that the branch requires
// has passed or was skipped. A required check that has not reported yet waits, as does one
// that is pending or was cancelled, because rerun.yml may run it again.
//
// A required check that failed before this turn of the queue began is a result of an earlier
// turn: when the queue pushed no new commit, because the branch already held the tip of the
// base branch, GitHub still shows it. The queue runs its workflow run again, once, and waits
// for the new result. A failure from this turn ends the turn, and so does an old failure that
// was already run again, or that is not a workflow run the queue can start again.

/** A check of the pull request as `gh pr checks --json name,bucket,startedAt,link` reports it. */
export interface Check {
  readonly name: string;
  /** pass, fail, pending, skipping or cancel. */
  readonly bucket: string;
  readonly startedAt: string;
  readonly link: string;
}

/** When this turn began, and whether the queue already ran the old failures again in it. */
export interface Turn {
  readonly since: string;
  readonly rerun: boolean;
}

export type Readiness =
  | { readonly state: 'ready' }
  | { readonly state: 'wait'; readonly waiting: readonly string[] }
  | { readonly state: 'failed'; readonly failed: readonly string[] }
  | { readonly state: 'rerun'; readonly runs: readonly string[] };

const DONE = new Set(['pass', 'skipping']);
const RUN_LINK = /\/actions\/runs\/(?<run>\d+)(?:\/|$)/u;

// The id of the workflow run a check belongs to, when it is one.
function runOf(check: Check): string | undefined {
  return RUN_LINK.exec(check.link)?.groups?.['run'];
}

// The failed check that the queue may run again in this turn, as its run id. A start time
// that cannot be read counts as this turn, so that check ends the turn instead.
function oldRun(check: Check, turn: Turn): string | undefined {
  const old = Date.parse(check.startedAt) < Date.parse(turn.since);
  return old && !turn.rerun ? runOf(check) : undefined;
}

/** Whether the checks named in `required` let the pull request merge now, in this turn. */
export function mergeReadiness(
  required: readonly string[],
  checks: readonly Check[],
  turn: Turn,
): Readiness {
  const checkOf = new Map(checks.map(check => [check.name, check]));
  const failing = required.flatMap(name => {
    const check = checkOf.get(name);
    return check?.bucket === 'fail' ? [check] : [];
  });
  const failed = failing.filter(check => oldRun(check, turn) === undefined);
  if (failed.length > 0) {
    return { state: 'failed', failed: failed.map(check => check.name) };
  }
  if (failing.length > 0) {
    const runs = failing.flatMap(check => oldRun(check, turn) ?? []);
    return { state: 'rerun', runs: [...new Set(runs)] };
  }
  const waiting = required.filter(
    name => !DONE.has(checkOf.get(name)?.bucket ?? ''),
  );
  // No required check at all means the list was not read: never a reason to merge.
  if (waiting.length > 0 || required.length === 0) {
    return { state: 'wait', waiting };
  }
  return { state: 'ready' };
}
