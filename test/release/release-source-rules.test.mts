import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
  type Candidate,
  releaseSource,
} from '../../.github/scripts/release-source-rules.mts';

const MERGE = 'aaa111';
const HEAD = 'bbb222';

function main(
  status: string,
  mergeCommit: string | null,
  base = 'main',
): Candidate {
  return { base: 'main', status, pulls: [{ number: 29, mergeCommit, base }] };
}

describe('releaseSource', () => {
  it('passes the merge commit of a pull request into main, in its history', () => {
    assert.equal(
      releaseSource(MERGE, [main('behind', MERGE)]),
      'pull request #29 into main',
    );
    assert.equal(
      releaseSource(MERGE, [main('identical', MERGE)]),
      'pull request #29 into main',
    );
  });

  it('fails the head commit of a merged pull request, which is in the history too', () => {
    assert.equal(releaseSource(HEAD, [main('behind', MERGE)]), undefined);
  });

  it('fails a commit on an unmerged branch or on no branch', () => {
    assert.equal(releaseSource(HEAD, [main('diverged', null)]), undefined);
    assert.equal(releaseSource(HEAD, [main('diverged', MERGE)]), undefined);
    assert.equal(releaseSource(MERGE, [main('diverged', MERGE)]), undefined);
  });

  it('fails the merge commit of a pull request into another branch', () => {
    assert.equal(
      releaseSource(MERGE, [main('behind', MERGE, 'feature')]),
      undefined,
    );
  });

  it('passes the merge commit of a pull request into main_vMAJOR', () => {
    const candidates: Candidate[] = [
      main('diverged', null),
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
