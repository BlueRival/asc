// Prints whether the release queue may merge a pull request: "ready", "wait: " and the
// required checks that have not passed yet, "failed: " and the required checks that failed,
// "rerun: " and the ids of the workflow runs to start again, because their required checks
// failed before this turn, or "reopen: " and the required checks that never reported, for which
// the pull request is to be closed and reopened. REQUIRED is a JSON list of the names of the checks the branch
// requires, CHECKS the JSON list that `gh pr checks --json name,bucket,startedAt,link` prints,
// SINCE the time this turn began, NOW the time now, RERUN true once the queue ran the old
// failures again, and REOPENED how many times it reopened the pull request in this turn.

import { z } from 'zod';
import { mergeReadiness } from './merge-rules.mts';
import { parseWith } from './parse.mts';

const MAX_TEXT = 200;
const MAX_LINK = 2000;
const MAX_CHECKS = 512;
const MAX_INPUT = 200_000;

const environmentSchema = z.object({
  REQUIRED: z.string().max(MAX_INPUT),
  CHECKS: z.string().max(MAX_INPUT),
  SINCE: z.iso.datetime(),
  NOW: z.iso.datetime(),
  RERUN: z.enum(['true', 'false']),
  REOPENED: z.string().regex(/^\d$/u),
});

const requiredSchema = z.array(z.string().max(MAX_TEXT)).max(MAX_CHECKS);

const checksSchema = z
  .array(
    z.object({
      name: z.string().max(MAX_TEXT),
      bucket: z.string().max(MAX_TEXT),
      startedAt: z.string().max(MAX_TEXT),
      link: z.string().max(MAX_LINK),
    }),
  )
  .max(MAX_CHECKS);

try {
  const input = parseWith(
    environmentSchema,
    // Only these variables, read by name: the rest of the environment may hold secrets.
    {
      REQUIRED: process.env['REQUIRED'],
      CHECKS: process.env['CHECKS'],
      SINCE: process.env['SINCE'],
      NOW: process.env['NOW'],
      RERUN: process.env['RERUN'],
      REOPENED: process.env['REOPENED'],
    },
    'REQUIRED, CHECKS, SINCE, NOW, RERUN or REOPENED is not valid',
  );
  const required = parseWith(
    requiredSchema,
    JSON.parse(input.REQUIRED),
    'REQUIRED is not a list of check names',
  );
  const checks = parseWith(
    checksSchema,
    JSON.parse(input.CHECKS),
    'CHECKS is not a list of checks',
  );
  const readiness = mergeReadiness(required, checks, {
    since: input.SINCE,
    now: input.NOW,
    rerun: input.RERUN === 'true',
    reopened: Number(input.REOPENED),
  });
  if (readiness.state === 'ready') {
    console.log('ready');
  } else if (readiness.state === 'wait') {
    console.log(`wait: ${readiness.waiting.join(', ')}`);
  } else if (readiness.state === 'reopen') {
    console.log(`reopen: ${readiness.missing.join(', ')}`);
  } else if (readiness.state === 'rerun') {
    console.log(`rerun: ${readiness.runs.join(' ')}`);
  } else {
    console.log(`failed: ${readiness.failed.join(', ')}`);
  }
} catch (caught) {
  if (!(caught instanceof Error)) {
    throw caught;
  }
  console.error(caught.message);
  process.exitCode = 1;
}
