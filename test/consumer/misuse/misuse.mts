// Wrong uses of asc that must not compile. Each ends with a comment that says so, and
// lint/must-not-compile.mts checks that the compiler reports an error on each such line and
// on no other. It is type checked, never run.

import ASC from 'asc';
import { z } from 'zod';

const source = async (key: string): Promise<string> =>
  await Promise.resolve(key);

const fine = new ASC({ schema: z.string(), get: source });

export const noSchema = new ASC({ get: source }); // does not compile: a schema is required

export const disagree = new ASC({ schema: z.number(), get: source }); // does not compile: the schema and the layers disagree on the value

export const typo = new ASC({
  schema: z.string(),
  get: source,
  memory: { tll: 5 }, // does not compile: tll is not a key of memory
});

export const noGet = new ASC({ schema: z.string(), layers: [{ set: source }] }); // does not compile: a layer needs get

export const notPromise = new ASC({
  schema: z.string(),
  get: (key: string) => key, // does not compile: get returns a Promise
});

await fine.get(42); // does not compile: the key is a string

await fine.set('k', 42); // does not compile: the value is a string

const wrong: number | undefined = await fine.get('k'); // does not compile: get resolves to a string

export { wrong };
