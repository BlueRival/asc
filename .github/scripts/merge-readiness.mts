// Prints whether the release queue may merge a pull request: "ready", "wait: " and the
// required checks that have not passed yet, or "failed: " and the required checks that
// failed. REQUIRED is a JSON list of the names of the checks the branch requires, and CHECKS
// the JSON list that `gh pr checks --json name,bucket` prints.

import { z } from 'zod';
import { mergeReadiness } from './merge-rules.mts';
import { parseWith } from './parse.mts';

const MAX_TEXT = 200;
const MAX_CHECKS = 512;
const MAX_INPUT = 200_000;

const environmentSchema = z.object({
  REQUIRED: z.string().max(MAX_INPUT),
  CHECKS: z.string().max(MAX_INPUT),
});

const requiredSchema = z.array(z.string().max(MAX_TEXT)).max(MAX_CHECKS);

const checksSchema = z
  .array(
    z.object({
      name: z.string().max(MAX_TEXT),
      bucket: z.string().max(MAX_TEXT),
    }),
  )
  .max(MAX_CHECKS);

try {
  const input = parseWith(
    environmentSchema,
    // Only these variables, read by name: the rest of the environment may hold secrets.
    { REQUIRED: process.env['REQUIRED'], CHECKS: process.env['CHECKS'] },
    'REQUIRED or CHECKS is not valid',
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
  const readiness = mergeReadiness(required, checks);
  if (readiness.state === 'ready') {
    console.log('ready');
  } else if (readiness.state === 'wait') {
    console.log(`wait: ${readiness.waiting.join(', ')}`);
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
