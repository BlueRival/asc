// Fails unless the tagged commit is the merge commit of a pull request into main, or into
// main_v<major> for an older major line, so that nothing else is released. TAG is the tag,
// COMMIT the commit it names, and CANDIDATES a JSON list of the branches that exist among
// those two, each with GitHub's compare status against the commit and the pull requests that
// contain the commit.

import { z } from 'zod';
import { parseWith } from './parse.mts';
import { releaseSource } from './release-source-rules.mts';

const MAX_TEXT = 200;
const MAX_INPUT = 1_000_000;
const MAX_PULLS = 1000;
const MAX_PULL_NUMBER = 1_000_000_000;

const commitSchema = z.string().regex(/^[0-9a-f]{40}$/u);
const branchSchema = z.string().regex(/^main(?:_v[1-9]\d{0,5})?$/u);

const environmentSchema = z.strictObject({
  TAG: z.string().min(1).max(MAX_TEXT).regex(/\S/u),
  COMMIT: commitSchema,
  CANDIDATES: z.string().min(1).max(MAX_INPUT),
});

const candidatesSchema = z
  .array(
    z.strictObject({
      base: branchSchema,
      status: z.enum(['ahead', 'behind', 'diverged', 'identical']),
      pulls: z
        .array(
          z.strictObject({
            number: z.int().min(1).max(MAX_PULL_NUMBER),
            // Left out by the workflow while the pull request is open.
            mergeCommit: commitSchema.exactOptional(),
            base: z.string().min(1).max(MAX_TEXT),
          }),
        )
        .max(MAX_PULLS),
    }),
  )
  .max(2);

try {
  const input = parseWith(
    environmentSchema,
    // Only these variables, read by name: the rest of the environment may hold secrets.
    {
      TAG: process.env['TAG'],
      COMMIT: process.env['COMMIT'],
      CANDIDATES: process.env['CANDIDATES'],
    },
    'TAG, COMMIT or CANDIDATES is not valid',
  );
  const candidates = parseWith(
    candidatesSchema,
    JSON.parse(input.CANDIDATES),
    'CANDIDATES is not a list of branches',
  );
  const source = releaseSource(input.COMMIT, candidates);
  if (source === undefined) {
    throw new Error(
      `${input.TAG} (${input.COMMIT}) is not the merge commit of a pull request into main ` +
        'or main_v<major>. Nothing is released.',
    );
  }
  console.log(`${input.TAG} is the merge commit of ${source}.`);
} catch (caught) {
  if (!(caught instanceof Error)) {
    throw caught;
  }
  console.error(caught.message);
  process.exitCode = 1;
}
