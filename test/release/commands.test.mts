// Each script, run the way a workflow runs it: as a command of its own, with its input in
// the environment and on the command line. The rules themselves are tested where they are
// written. These tests cover what only a real run shows: that Node.js loads the script, that
// it reads its input, and what it prints and exits with.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, it } from 'vitest';
import { type GitEnvironment } from '../../.github/scripts/git.mts';
import { type Check } from '../../.github/scripts/merge-rules.mts';
import { makeRepo, removeRepo } from './repo.mts';

const SCRIPTS = fileURLToPath(
  new URL('../../.github/scripts/', import.meta.url),
);

// What a command left behind.
interface Ran {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

// Where a command runs, and with which environment variables.
interface Place {
  readonly cwd: string;
  readonly environment: GitEnvironment;
}

// The command gets only the variables named here, and the search path, so that a variable
// of the machine the tests run on cannot change what it does.
function run(script: string, args: readonly string[], place: Place): Ran {
  const ran = spawnSync(process.execPath, [`${SCRIPTS}${script}`, ...args], {
    cwd: place.cwd,
    env: { PATH: process.env['PATH'], ...place.environment },
    encoding: 'utf8',
  });
  return { status: ran.status, stdout: ran.stdout, stderr: ran.stderr };
}

// A script that does not read a repository runs here.
const ANYWHERE = SCRIPTS;

// merge-readiness.mts, with the checks Test and Lint required, in a turn that began at 18:00
// and has not run old failures again.
function readiness(checks: readonly Check[]): Ran {
  return run('merge-readiness.mts', [], {
    cwd: ANYWHERE,
    environment: {
      REQUIRED: JSON.stringify(['Test', 'Lint']),
      CHECKS: JSON.stringify(checks),
      SINCE: '2026-12-21T18:00:00Z',
      NOW: '2026-12-21T18:01:00Z',
      RERUN: 'false',
      REOPENED: '0',
    },
  });
}

// A check of the run 111, started in this turn unless `startedAt` says otherwise.
function checkOf(
  name: string,
  bucket: string,
  startedAt = '2026-12-21T18:05:00Z',
): Check {
  return {
    name,
    bucket,
    startedAt,
    link: 'https://github.com/o/r/actions/runs/111/job/9',
  };
}

describe('a release script that reads no repository, run as a command', () => {
  it('rerun prints rerun, and why, when GitHub found no runner for every failed job', () => {
    const ran = run('rerun.mts', [], {
      cwd: ANYWHERE,
      environment: {
        ATTEMPT: '1',
        JOBS: JSON.stringify([
          {
            name: 'Real run / macOS arm64, Node 22',
            annotations: [
              'The job was not acquired by Runner of type hosted even after multiple attempts',
            ],
          },
        ]),
      },
    });

    assert.deepEqual(ran, {
      status: 0,
      stdout:
        'rerun: GitHub found no runner for: Real run / macOS arm64, Node 22\n',
      stderr: '',
    });
  });

  it('rerun prints stop, and why, when a job failed on its own', () => {
    const ran = run('rerun.mts', [], {
      cwd: ANYWHERE,
      environment: {
        ATTEMPT: '1',
        JOBS: '[{"name":"Lint","annotations":["Process completed with exit code 1."]}]',
      },
    });

    assert.deepEqual(ran, {
      status: 0,
      stdout: 'stop: Lint failed on its own\n',
      stderr: '',
    });
  });

  it('rerun fails, and says why, when JOBS is not a list of jobs', () => {
    const ran = run('rerun.mts', [], {
      cwd: ANYWHERE,
      environment: { ATTEMPT: '1', JOBS: '{"name":"Lint"}' },
    });

    assert.equal(ran.status, 1);
    assert.equal(ran.stdout, '');
    assert.match(ran.stderr, /^JOBS is not a list of jobs:\n /u);
  });

  it('admission prints the admin who approved the head commit', () => {
    const head = 'a'.repeat(40);
    const ran = run('admission.mts', [], {
      cwd: ANYWHERE,
      environment: {
        HEAD: head,
        BOT_NAME: 'bluerival-release-bot[bot]',
        APPROVALS: JSON.stringify([
          { login: 'wes', role: 'write', commit: head },
          { login: 'ada', role: 'admin', commit: head },
        ]),
      },
    });

    assert.deepEqual(ran, { status: 0, stdout: 'ada\n', stderr: '' });
  });

  it('admission prints nothing when only the write role approved', () => {
    const head = 'a'.repeat(40);
    const ran = run('admission.mts', [], {
      cwd: ANYWHERE,
      environment: {
        HEAD: head,
        BOT_NAME: 'bluerival-release-bot[bot]',
        APPROVALS: JSON.stringify([
          { login: 'wes', role: 'write', commit: head },
        ]),
      },
    });

    assert.deepEqual(ran, { status: 0, stdout: '', stderr: '' });
  });

  it('admission fails, and says why, when APPROVALS is not a list of approvals', () => {
    const ran = run('admission.mts', [], {
      cwd: ANYWHERE,
      environment: {
        HEAD: 'a'.repeat(40),
        BOT_NAME: 'bluerival-release-bot[bot]',
        APPROVALS: '{"login":"ada"}',
      },
    });

    assert.equal(ran.status, 1);
    assert.equal(ran.stdout, '');
    assert.match(ran.stderr, /^APPROVALS is not a list of approvals:\n /u);
  });

  it('merge-readiness prints ready, or the checks that wait or failed', () => {
    assert.deepEqual(
      readiness([checkOf('Test', 'pass'), checkOf('Lint', 'skipping')]),
      { status: 0, stdout: 'ready\n', stderr: '' },
    );
    assert.deepEqual(readiness([checkOf('Lint', 'pass')]), {
      status: 0,
      stdout: 'wait: Test\n',
      stderr: '',
    });
    assert.deepEqual(readiness([checkOf('Lint', 'fail')]), {
      status: 0,
      stdout: 'failed: Lint\n',
      stderr: '',
    });
  });

  it('merge-readiness prints the runs to start again for a failure from before the turn', () => {
    assert.deepEqual(
      readiness([checkOf('Test', 'fail', '2026-12-21T17:00:00Z')]),
      { status: 0, stdout: 'rerun: 111\n', stderr: '' },
    );
  });

  it('merge-readiness prints the checks to reopen the pull request for', () => {
    assert.deepEqual(
      run('merge-readiness.mts', [], {
        cwd: ANYWHERE,
        environment: {
          REQUIRED: '["Sonar"]',
          CHECKS: '[]',
          SINCE: '2026-12-21T18:00:00Z',
          NOW: '2026-12-21T18:04:00Z',
          RERUN: 'false',
          REOPENED: '1',
        },
      }),
      { status: 0, stdout: 'reopen: Sonar\n', stderr: '' },
    );
  });

  it('merge-readiness fails, and says why, when SINCE is not a time', () => {
    const ran = run('merge-readiness.mts', [], {
      cwd: ANYWHERE,
      environment: {
        REQUIRED: '["Test"]',
        CHECKS: '[]',
        SINCE: 'today',
        NOW: '2026-12-21T18:01:00Z',
        RERUN: 'false',
        REOPENED: '0',
      },
    });

    assert.equal(ran.status, 1);
    assert.equal(ran.stdout, '');
    assert.match(
      ran.stderr,
      /^REQUIRED, CHECKS, SINCE, NOW, RERUN or REOPENED is not valid:\n /u,
    );
  });

  it('merge-readiness fails, and says why, when CHECKS is not a list of checks', () => {
    const ran = run('merge-readiness.mts', [], {
      cwd: ANYWHERE,
      environment: {
        REQUIRED: '["Test"]',
        CHECKS: '{"name":"Test"}',
        SINCE: '2026-12-21T18:00:00Z',
        NOW: '2026-12-21T18:01:00Z',
        RERUN: 'false',
        REOPENED: '0',
      },
    });

    assert.equal(ran.status, 1);
    assert.equal(ran.stdout, '');
    assert.match(ran.stderr, /^CHECKS is not a list of checks:\n /u);
  });

  it('publish-tag prints latest for a version above the latest on npm', () => {
    const ran = run('publish-tag.mts', [], {
      cwd: ANYWHERE,
      environment: { VERSION: '4.1.13', LATEST: '4.1.12' },
    });

    assert.deepEqual(ran, { status: 0, stdout: 'latest\n', stderr: '' });
  });

  it('publish-tag prints previous for a version below the latest on npm', () => {
    const ran = run('publish-tag.mts', [], {
      cwd: ANYWHERE,
      environment: { VERSION: '4.1.12', LATEST: '4.1.13' },
    });

    assert.deepEqual(ran, { status: 0, stdout: 'previous\n', stderr: '' });
  });

  it('publish-tag fails, and says why, without LATEST', () => {
    const ran = run('publish-tag.mts', [], {
      cwd: ANYWHERE,
      environment: { VERSION: '4.1.12' },
    });

    assert.equal(ran.status, 1);
    assert.equal(ran.stdout, '');
    assert.match(ran.stderr, /^VERSION or LATEST is not valid:\n {2}LATEST: /u);
  });

  it('release-order passes when the version below is on npm', () => {
    const ran = run('release-order.mts', [], {
      cwd: ANYWHERE,
      environment: {
        VERSION: '4.1.13',
        TAGS: 'v4.1.11\nv4.1.12\nv4.1.13\n',
        PUBLISHED: '["4.1.11","4.1.12"]',
      },
    });

    assert.deepEqual(ran, { status: 0, stdout: '', stderr: '' });
  });

  it('release-order fails, and names the release to publish first, when it is not', () => {
    const ran = run('release-order.mts', [], {
      cwd: ANYWHERE,
      environment: {
        VERSION: '4.1.13',
        TAGS: 'v4.1.11\nv4.1.12\nv4.1.13\n',
        PUBLISHED: '["4.1.11"]',
      },
    });

    assert.deepEqual(ran, {
      status: 1,
      stdout: '',
      stderr:
        '4.1.12 is not on npm yet. Releases are published in order: run the release of ' +
        'v4.1.12 first, then run this one again.\n',
    });
  });

  it('release-order fails when PUBLISHED is not JSON', () => {
    const ran = run('release-order.mts', [], {
      cwd: ANYWHERE,
      environment: {
        VERSION: '4.1.13',
        TAGS: 'v4.1.12',
        PUBLISHED: 'npm error',
      },
    });

    assert.equal(ran.status, 1);
    assert.equal(ran.stdout, '');
    assert.match(ran.stderr, /JSON/u);
  });

  it('release-order fails, and says why, when PUBLISHED is not a list of versions', () => {
    const ran = run('release-order.mts', [], {
      cwd: ANYWHERE,
      environment: {
        VERSION: '4.1.13',
        TAGS: 'v4.1.12',
        PUBLISHED: '"4.1.12"',
      },
    });

    assert.equal(ran.status, 1);
    assert.equal(ran.stdout, '');
    assert.match(ran.stderr, /^PUBLISHED is not a list of versions:\n /u);
  });

  it('change-scope prints the scope that BODY declares', () => {
    const ran = run('change-scope.mts', [], {
      cwd: ANYWHERE,
      environment: { BODY: 'A change.\n\nchange_scope: minor\n' },
    });

    assert.deepEqual(ran, { status: 0, stdout: 'minor\n', stderr: '' });
  });

  it('change-scope prints DEFAULT_SCOPE when there is no description', () => {
    const ran = run('change-scope.mts', [], {
      cwd: ANYWHERE,
      environment: { DEFAULT_SCOPE: 'revision' },
    });

    assert.deepEqual(ran, { status: 0, stdout: 'revision\n', stderr: '' });
  });

  it('change-scope fails, and says what to add, when no scope is declared', () => {
    const ran = run('change-scope.mts', [], { cwd: ANYWHERE, environment: {} });

    assert.deepEqual(ran, {
      status: 1,
      stdout: '',
      stderr:
        'change_scope: missing. Add one line to the description: ' +
        '"change_scope: revision", "change_scope: minor" or "change_scope: major".\n',
    });
  });

  it('change-scope refuses a description that is longer than a description can be', () => {
    const ran = run('change-scope.mts', [], {
      cwd: ANYWHERE,
      environment: { BODY: 'a'.repeat(100_001) },
    });

    assert.deepEqual(ran, {
      status: 1,
      stdout: '',
      stderr:
        'BODY or DEFAULT_SCOPE is not valid:\n' +
        '  BODY: Too big: expected string to have <=100000 characters\n',
    });
  });

  it('set-version fails, and says how it is used, without a scope', () => {
    const ran = run('set-version.mts', [], { cwd: ANYWHERE, environment: {} });

    assert.deepEqual(ran, {
      status: 1,
      stdout: '',
      stderr:
        'set-version: usage: set-version.mts [--preview] <revision|minor|major>\n',
    });
  });
});

describe('a release script that reads a repository, run as a command', () => {
  let repo = '';

  beforeEach(() => {
    repo = makeRepo('1.2.3');
  });

  afterEach(() => {
    removeRepo(repo);
  });

  it('set-version --preview prints the version a merge now would get', () => {
    const ran = run('set-version.mts', ['--preview', 'minor'], {
      cwd: repo,
      environment: { BASE_REF: 'main', BODY: '## Change log\n- Fixed: a.' },
    });

    assert.deepEqual(ran, {
      status: 0,
      stdout: 'version: 1.3.0\n',
      stderr: '',
    });
  });
});
