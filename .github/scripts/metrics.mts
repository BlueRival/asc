// Measures the health metrics of the project and compares each with its bar in
// .github/metrics.json. See metrics-rules.mts for the ratchet.
//
//   npm run metrics              measure and compare: exits with 1 when a metric got worse
//   npm run metrics -- --write   also move the bar of each metric that did better
//
// Run `npm test` first: it writes the coverage and the count of the tests into coverage/.
// npm pack measures the size of the package. The other metrics come from services: npm audit, the OpenSSF Scorecard, the OpenSSF Best
// Practices badge, GitHub and npm. A service that does not answer leaves its metric
// unmeasured, which warns. GitHub is asked through gh, which needs GH_TOKEN in a workflow.
//
// Run `npm run lint` first too: the lint reads the types of the built package.
//
// One number of the file is not measured here: testTimeMinutes. The Test time job of CI
// measures the run it is in.

import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import {
  compare,
  describeFinding,
  LEVELS,
  levelOf,
  type Measured,
  median,
  minutesBetween,
  packageSize,
  raised,
  sizeCeiling,
  testsPerStatement,
  testsUnder,
  type Values,
} from './metrics-rules.mts';
import { parseWith, type Unchecked } from './parse.mts';

const BARS_FILE = '.github/metrics.json';
const COVERAGE_FILE = 'coverage/coverage-summary.json';
const TESTS_FILE = 'coverage/tests.json';
// The tests of src: coverage measures src only, so only these count against its statements.
const UNIT_TESTS = 'test/unit';
const OXLINT = 'node_modules/.bin/oxlint';
const SERVICE_TIMEOUT_MS = 20_000;
const MAX_OUTPUT = 50_000_000;
// npm's own limit for a package is far below this; it only bounds the number.
const MAX_PACKAGE_BYTES = 10_000_000_000;
// An odd number, so one slow release does not move the median.
const RELEASES_MEASURED = 5;
// The step of release.yml that sends the package to npm.
const PUBLISH_STEP = 'Publish that package';
const MIN_COMPARABLES = 2;
const MAX_COMPARABLES = 5;

const percent = z.number().min(0).max(100);
const count = z.number().int().min(0).max(1_000_000);

const barsSchema = z.strictObject({
  statementCoverage: percent,
  branchCoverage: percent,
  functionCoverage: percent,
  lineCoverage: percent,
  testsPerStatement: z.number().min(0).max(1000),
  lintFindings: count,
  vulnerabilities: count,
  scorecard: z.number().min(0).max(10),
  bestPracticesLevel: z.enum(LEVELS),
  // The number of the project on bestpractices.dev, or null before it has one.
  bestPracticesProject: z.number().int().min(1).nullable(),
  releaseMinutes: z.number().min(0).max(100_000),
  testTimeMinutes: z.number().int().min(1).max(600),
  // The size of the package, its ceiling, and the packages the ceiling comes from (L7 of the
  // open-source standard).
  size: z.strictObject({
    bytes: z.number().int().min(1).max(MAX_PACKAGE_BYTES),
    ceiling: z.number().int().min(1).max(MAX_PACKAGE_BYTES),
    comparables: z
      .array(
        z.strictObject({
          name: z.string().min(1).max(214),
          version: z.string().min(1).max(100),
          bytes: z.number().int().min(1).max(MAX_PACKAGE_BYTES),
          why: z.string().min(1).max(400),
        }),
      )
      .min(MIN_COMPARABLES)
      .max(MAX_COMPARABLES)
      .readonly(),
  }),
});

type Bars = z.output<typeof barsSchema>;

const coverageSchema = z.object({
  total: z.object({
    statements: z.object({ pct: percent, total: count }),
    branches: z.object({ pct: percent }),
    functions: z.object({ pct: percent }),
    lines: z.object({ pct: percent }),
  }),
});

const testsSchema = z.object({
  testResults: z
    .array(
      z.object({
        name: z.string().max(4096),
        assertionResults: z
          .array(z.object({ status: z.string().max(100) }))
          .max(100_000),
      }),
    )
    .max(10_000),
});

// The last releases, each with the id of its run and the time of its merge.
const releasesSchema = z
  .array(
    z.object({
      id: z.number().int().min(1),
      merged: z.iso.datetime({ offset: true }),
    }),
  )
  .min(1)
  .max(RELEASES_MEASURED);

const packageSchema = z.object({
  repository: z.object({
    url: z
      .string()
      .regex(/^git\+https:\/\/github\.com\/[\w.-]+\/[\w.-]+\.git$/u),
  }),
});

// The JSON file as the schema types it. Throws, with `advice` after the problems, when it
// does not fit.
function readWith<Schema extends z.ZodType>(
  schema: Schema,
  file: string,
  advice = '',
): z.output<Schema> {
  return parseWith(
    schema,
    JSON.parse(readFileSync(file, 'utf8')),
    `${file} is not valid${advice}`,
  );
}

// Asks a service. undefined, and a warning, when it does not answer as expected.
async function ask<T>(what: string, question: () => Promise<T>) {
  try {
    return await question();
  } catch (caught) {
    const reason =
      caught instanceof Error ? caught.message : 'it failed with no error';
    console.log(
      `::warning::${what} not measured: ${reason.split('\n')[0] ?? reason}`,
    );
    return undefined;
  }
}

async function getJson(url: string): Promise<Unchecked> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(SERVICE_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`${url} answered ${String(response.status)}`);
  }
  return await response.json();
}

// The output of a command, also when it exits with a code other than 0, as npm audit does
// when it finds a vulnerability. A command that prints nothing has failed.
async function output(command: string, args: readonly string[]) {
  return await new Promise<string>((done, fail) => {
    execFile(command, args, { maxBuffer: MAX_OUTPUT }, (error, stdout) => {
      if (stdout === '') {
        fail(error ?? new Error(`${command} printed nothing`));
        return;
      }
      done(stdout);
    });
  });
}

async function vulnerabilities(): Promise<number> {
  const schema = z.object({
    metadata: z.object({ vulnerabilities: z.object({ total: count }) }),
  });
  const audit = parseWith(
    schema,
    JSON.parse(await output('npm', ['audit', '--json'])),
    'npm audit answered in a form this script does not know',
  );
  return audit.metadata.vulnerabilities.total;
}

async function lintFindings(): Promise<number> {
  const schema = z.object({
    diagnostics: z.array(z.object({ message: z.string() })).max(100_000),
  });
  const lint = parseWith(
    schema,
    JSON.parse(await output(OXLINT, ['--format=json'])),
    'oxlint answered in a form this script does not know',
  );
  return lint.diagnostics.length;
}

// The unpacked size of the package as npm would publish it. npm prints the JSON on stdout and
// the output of the build that prepack runs on stderr.
async function packageBytes(): Promise<number> {
  const schema = z
    .tuple([z.object({ unpackedSize: z.int().min(1).max(MAX_PACKAGE_BYTES) })])
    .rest(z.object({}));
  const packed = parseWith(
    schema,
    JSON.parse(await output('npm', ['pack', '--dry-run', '--json'])),
    'npm pack answered in a form this script does not know',
  );
  return packed[0].unpackedSize;
}

async function scorecard(repo: string): Promise<number> {
  const schema = z.object({ score: z.number().min(0).max(10) });
  const answer = await getJson(
    `https://api.securityscorecards.dev/projects/github.com/${repo}`,
  );
  return parseWith(schema, answer, 'Scorecard answered in an unknown form')
    .score;
}

async function bestPracticesLevel(project: number | null): Promise<number> {
  if (project === null) {
    return LEVELS.indexOf('none');
  }
  const answer = parseWith(
    z.record(z.string().max(200), z.json()),
    await getJson(
      `https://www.bestpractices.dev/projects/${String(project)}.json`,
    ),
    'bestpractices.dev answered in an unknown form',
  );
  const level = parseWith(
    z.enum(LEVELS),
    answer['badge_level'],
    'bestpractices.dev gave an unknown badge level',
  );
  return LEVELS.indexOf(level);
}

// When a run of the release workflow had sent the package to npm.
async function sentToNpm(repo: string, run: number): Promise<string> {
  const steps = `.jobs[].steps[] | select(.name == "${PUBLISH_STEP}") | .completed_at`;
  const path = `repos/${repo}/actions/runs/${String(run)}/jobs?per_page=100`;
  const time = await output('gh', ['api', path, '--jq', steps]);
  return z.iso.datetime().parse(time.trim());
}

// The minutes from the merge until the package is sent to npm, as the median of the last
// releases that went through. The time npm then takes to show the version is left out: in the
// 12 releases up to 3.0.39 it took 1.5 to 6.4 minutes, while the run of asc before it took 1.1
// to 1.8 in 11 of them. asc cannot change npm's part, and it hid whether asc's own got slower.
async function releaseMinutes(repo: string): Promise<number> {
  // release.yml also runs for pull requests and for main. Only a run for a version tag is a
  // release.
  const path = `repos/${repo}/actions/workflows/release.yml/runs?status=success&event=push&per_page=100`;
  const fields = `[.workflow_runs[] | select(.head_branch | startswith("v")) | {id, merged: .head_commit.timestamp}][:${String(RELEASES_MEASURED)}]`;
  const releases = parseWith(
    releasesSchema,
    JSON.parse(await output('gh', ['api', path, '--jq', fields])),
    'GitHub answered with releases this script does not know',
  );
  const minutes = await Promise.all(
    releases.map(async ({ id, merged }) =>
      minutesBetween(merged, await sentToNpm(repo, id)),
    ),
  );
  return median(minutes);
}

// The metrics that npm test wrote into coverage/.
function measureTests(): Measured {
  const coverage = readWith(
    coverageSchema,
    COVERAGE_FILE,
    '. Run `npm test` first',
  ).total;
  const tests = testsUnder(
    readWith(testsSchema, TESTS_FILE, '. Run `npm test` first').testResults,
    resolve(UNIT_TESTS),
  );
  return {
    statementCoverage: coverage.statements.pct,
    branchCoverage: coverage.branches.pct,
    functionCoverage: coverage.functions.pct,
    lineCoverage: coverage.lines.pct,
    testsPerStatement: testsPerStatement(tests, coverage.statements.total),
  };
}

// The metrics of the code that commands measure. One that fails is left out.
async function measureCode(): Promise<Measured> {
  const [findings, audit] = await Promise.all([
    ask('lintFindings', lintFindings),
    ask('vulnerabilities', vulnerabilities),
  ]);
  return { lintFindings: findings, vulnerabilities: audit };
}

// One after the other: the pack builds dist again, and the lint reads the types in dist. The
// size is not a service: when npm pack fails, the check fails.
async function measureCodeThenPack() {
  const code = await measureCode();
  return { code, bytes: await packageBytes() };
}

// The metrics that services give. One that does not answer is left out.
async function measureServices(bars: Bars): Promise<Measured> {
  const project = readWith(packageSchema, 'package.json');
  const repo = project.repository.url.slice(
    'git+https://github.com/'.length,
    -'.git'.length,
  );
  const [score, level, minutes] = await Promise.all([
    ask('scorecard', async () => await scorecard(repo)),
    ask(
      'bestPracticesLevel',
      async () => await bestPracticesLevel(bars.bestPracticesProject),
    ),
    ask('releaseMinutes', async () => await releaseMinutes(repo)),
  ]);
  return {
    scorecard: score,
    bestPracticesLevel: level,
    releaseMinutes: minutes,
  };
}

// The bars as numbers: the level of the badge by its place in LEVELS.
const values = (bars: Bars): Values => ({
  ...bars,
  bestPracticesLevel: LEVELS.indexOf(bars.bestPracticesLevel),
});

// The file after --write: each bar that did better moved, and the size and its ceiling
// recorded.
function written(bars: Bars, measured: Measured, bytes: number): Bars {
  const next = raised(values(bars), measured);
  return {
    ...bars,
    ...next,
    bestPracticesLevel: LEVELS[next.bestPracticesLevel] ?? 'none',
    size: {
      ...bars.size,
      bytes,
      ceiling: sizeCeiling(bars.size.comparables),
    },
  };
}

async function main(): Promise<void> {
  const bars = readWith(barsSchema, BARS_FILE);
  const [{ code, bytes }, services] = await Promise.all([
    measureCodeThenPack(),
    measureServices(bars),
  ]);
  const measured = { ...measureTests(), ...code, ...services };
  const findings = compare(values(bars), measured);
  for (const finding of findings) {
    console.log(`::${levelOf(finding)}::${describeFinding(finding)}`);
  }
  const size = packageSize(bars.size, bytes);
  console.log(`::${size.fails ? 'error' : 'notice'}::${size.text}`);
  if (process.argv.includes('--write')) {
    const file = written(bars, measured, bytes);
    writeFileSync(BARS_FILE, `${JSON.stringify(file, null, 2)}\n`);
  }
  if (findings.some(finding => finding.fails)) {
    console.error(`A metric got worse. The bars are in ${BARS_FILE}.`);
  }
  if (size.fails || findings.some(finding => finding.fails)) {
    process.exitCode = 1;
  }
}

try {
  await main();
} catch (caught) {
  if (!(caught instanceof Error)) {
    throw caught;
  }
  console.error(caught.message);
  process.exitCode = 1;
}
