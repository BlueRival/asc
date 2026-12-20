// When the release queue may merge a pull request: when every check that the branch requires
// has passed or was skipped. A required check that has not reported yet waits, as does one
// that is pending or was cancelled, because rerun.yml may run it again.

/** A check of the pull request as `gh pr checks --json name,bucket` reports it. */
export interface Check {
  readonly name: string;
  readonly bucket: string;
}

export type Readiness =
  | { readonly state: 'ready' }
  | { readonly state: 'wait'; readonly waiting: readonly string[] }
  | { readonly state: 'failed'; readonly failed: readonly string[] };

const DONE = new Set(['pass', 'skipping']);

/** Whether the checks named in `required` let the pull request merge now. */
export function mergeReadiness(
  required: readonly string[],
  checks: readonly Check[],
): Readiness {
  const bucketOf = new Map(checks.map(check => [check.name, check.bucket]));
  const failed = required.filter(name => bucketOf.get(name) === 'fail');
  if (failed.length > 0) {
    return { state: 'failed', failed };
  }
  const waiting = required.filter(name => !DONE.has(bucketOf.get(name) ?? ''));
  // No required check at all means the list was not read: never a reason to merge.
  if (waiting.length > 0 || required.length === 0) {
    return { state: 'wait', waiting };
  }
  return { state: 'ready' };
}
