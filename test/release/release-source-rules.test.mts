import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
  type Candidate,
  type CompareStatus,
  releaseSource,
} from '../../.github/scripts/release-source-rules.mts';

const MERGE = 'aaa111';
const HEAD = 'bbb222';

// Main's compare status against the tagged commit, with pull request 29 into BASE, merged as MERGE.
function main(status: CompareStatus, base = 'main'): Candidate {
  return {
    base: 'main',
    status,
    pulls: [{ number: 29, mergeCommit: MERGE, base }],
  };
}

// Main, with an open pull request that contains the tagged commit.
const UNMERGED: Candidate = {
  base: 'main',
  status: 'diverged',
  pulls: [{ number: 30, base: 'main' }],
};

describe('releaseSource', () => {
  it('passes the merge commit of a pull request into main, in its history', () => {
    assert.equal(
      releaseSource(MERGE, [main('behind')]),
      'pull request #29 into main',
    );
    assert.equal(
      releaseSource(MERGE, [main('identical')]),
      'pull request #29 into main',
    );
  });

  it('fails the head commit of a merged pull request, which is in the history too', () => {
    assert.equal(releaseSource(HEAD, [main('behind')]), undefined);
  });

  it('fails a commit on an unmerged branch or on no branch', () => {
    assert.equal(releaseSource(HEAD, [UNMERGED]), undefined);
    assert.equal(releaseSource(HEAD, [main('diverged')]), undefined);
    assert.equal(releaseSource(MERGE, [main('diverged')]), undefined);
  });

  it('fails the merge commit of a pull request into another branch', () => {
    assert.equal(releaseSource(MERGE, [main('behind', 'feature')]), undefined);
  });

  it('passes the merge commit of a pull request into main_vMAJOR', () => {
    const candidates: Candidate[] = [
      UNMERGED,
      {
        base: 'main_v2',
        status: 'behind',
        pulls: [{ number: 7, mergeCommit: MERGE, base: 'main_v2' }],
      },
    ];

    assert.equal(
      releaseSource(MERGE, candidates),
      'pull request #7 into main_v2',
    );
  });

  it('fails when no branch exists to check against', () => {
    assert.equal(releaseSource(MERGE, []), undefined);
  });
});
