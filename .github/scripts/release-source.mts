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
const MAX_LIST = 1000;

const environmentSchema = z.object({
  TAG: z.string().max(MAX_TEXT),
  COMMIT: z.string().max(MAX_TEXT),
  CANDIDATES: z.string().max(MAX_INPUT),
});

const candidatesSchema = z
  .array(
    z.object({
      base: z.string().max(MAX_TEXT),
      status: z.string().max(MAX_TEXT),
      pulls: z
        .array(
          z.object({
            number: z.int(),
            mergeCommit: z.string().max(MAX_TEXT).nullable(),
            base: z.string().max(MAX_TEXT),
          }),
        )
        .max(MAX_LIST),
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
