import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { admittedBy } from '../../.github/scripts/admission-rules.mts';

const HEAD = 'a'.repeat(40);
const OLDER = 'b'.repeat(40);
const BOT = 'bluerival-release-bot[bot]';

describe('admittedBy', () => {
  it('admits an approval by an admin of the head commit', () => {
    assert.equal(
      admittedBy([{ login: 'ada', role: 'admin', commit: HEAD }], HEAD, BOT),
      'ada',
    );
  });

  it('refuses an approval by someone with the write role', () => {
    assert.equal(
      admittedBy([{ login: 'wes', role: 'write', commit: HEAD }], HEAD, BOT),
      undefined,
    );
  });

  it('refuses the roles below admin, and no role at all', () => {
    const approvals = ['maintain', 'triage', 'read', 'none', ''].map(role => ({
      login: `has-${role}`,
      role,
      commit: HEAD,
    }));

    assert.equal(admittedBy(approvals, HEAD, BOT), undefined);
  });

  it('refuses an admin approval of an older commit than the head', () => {
    assert.equal(
      admittedBy([{ login: 'ada', role: 'admin', commit: OLDER }], HEAD, BOT),
      undefined,
    );
  });

  it('refuses the release bot, whatever role it is given', () => {
    assert.equal(
      admittedBy([{ login: BOT, role: 'admin', commit: HEAD }], HEAD, BOT),
      undefined,
    );
  });

  it('admits the admin among other approvals that do not count', () => {
    assert.equal(
      admittedBy(
        [
          { login: 'wes', role: 'write', commit: HEAD },
          { login: 'ada', role: 'admin', commit: OLDER },
          { login: 'grace', role: 'admin', commit: HEAD },
        ],
        HEAD,
        BOT,
      ),
      'grace',
    );
  });

  it('refuses when there is no approval', () => {
    assert.equal(admittedBy([], HEAD, BOT), undefined);
  });
});
