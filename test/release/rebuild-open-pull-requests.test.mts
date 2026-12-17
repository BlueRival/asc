import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { parsePullRequests } from '../../.github/scripts/rebuild-open-pull-requests.mts';

describe('parsePullRequests', () => {
  it('reads the pull requests as gh pr list prints them', () => {
    const printed =
      '[{"headRefName":"change","isCrossRepository":false,"number":33},' +
      '{"headRefName":"from-a-fork","isCrossRepository":true,"number":34}]';

    assert.deepEqual(parsePullRequests(printed), [
      { headRefName: 'change', isCrossRepository: false, number: 33 },
      { headRefName: 'from-a-fork', isCrossRepository: true, number: 34 },
    ]);
  });

  it('reads a list without pull requests', () => {
    assert.deepEqual(parsePullRequests('[]'), []);
  });

  it('refuses output that is not a list', () => {
    assert.throws(() => parsePullRequests('{}'), {
      message:
        'gh pr list did not print the pull requests as expected:\n' +
        '  Invalid input: expected array, received object',
    });
  });

  it.each([
    [
      'without the name of its branch',
      '[{"isCrossRepository":false,"number":33}]',
      '  0.headRefName: Invalid input: expected string, received undefined',
    ],
    [
      'whose number is text',
      '[{"headRefName":"change","isCrossRepository":false,"number":"33"}]',
      '  0.number: Invalid input: expected number, received string',
    ],
    [
      'with a field that was not asked for',
      '[{"headRefName":"change","isCrossRepository":false,"number":33,"title":"A"}]',
      '  0: Unrecognized key: "title"',
    ],
  ])('refuses a pull request %s', (_what, printed, problem) => {
    assert.throws(() => parsePullRequests(printed), {
      message: `gh pr list did not print the pull requests as expected:\n${problem}`,
    });
  });
});
