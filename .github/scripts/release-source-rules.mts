// Which pull request a release comes from. Only the merge commit of a pull request into main,
// or into main_v<major> for an older major line, is released. Nothing here reads git or the
// network, so every rule is tested without them.

/** GitHub's compare status of a branch against a commit. */
export type CompareStatus = 'ahead' | 'behind' | 'diverged' | 'identical';

/** A pull request that contains a commit, as GitHub lists it for that commit. */
export interface PullRequest {
  readonly number: number;
  /** The commit GitHub made when it merged the pull request; absent while it is open. */
  readonly mergeCommit?: string;
  readonly base: string;
}

/** A branch a release may come from, and what GitHub says about the tagged commit there. */
export interface Candidate {
  readonly base: string;
  /** GitHub's compare status of the branch against the tagged commit. */
  readonly status: CompareStatus;
  /** The pull requests that contain the tagged commit. */
  readonly pulls: readonly PullRequest[];
}

// The tagged commit is in the history of the branch: at its tip, or below it.
const IN_HISTORY: ReadonlySet<CompareStatus> = new Set(['behind', 'identical']);

/**
 * "pull request #N into BASE" for the first candidate where `commit` is in the branch and is
 * the merge commit of a pull request into it, or undefined when there is none.
 */
export function releaseSource(
  commit: string,
  candidates: readonly Candidate[],
): string | undefined {
  for (const candidate of candidates) {
    const pull = candidate.pulls.find(
      each => each.mergeCommit === commit && each.base === candidate.base,
    );
    if (pull !== undefined && IN_HISTORY.has(candidate.status)) {
      return `pull request #${String(pull.number)} into ${candidate.base}`;
    }
  }
  return undefined;
}
