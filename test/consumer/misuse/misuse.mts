// Wrong uses of asc that must not compile. Each ends with a comment that says so, and
// lint/must-not-compile.mts checks that the compiler reports an error on each such line and
// on no other. It is type checked, never run.

import ASC, { type CacheLayer, type Validate } from 'asc';
import { z } from 'zod';

interface User {
  readonly id: string;
}

type Unchecked = Parameters<Validate<User>>[0];

declare function parseUser(value: Unchecked): User;
declare function parseUserLater(value: Unchecked): Promise<User>;
declare function checkUser(value: Unchecked): void;
declare function readUser(id: string): Promise<Unchecked>;
declare const numbers: CacheLayer<string, number>;

const source = async (key: string): Promise<string> =>
  await Promise.resolve(key);

const fine = new ASC({ get: source });
const users = new ASC({ validate: parseUser, get: readUser });

export const layerDisagrees = new ASC({ get: source, layers: [numbers] }); // does not compile: the layer keeps another type than get gives

export const layerNotValidated = new ASC({
  validate: parseUser,
  layers: [numbers], // does not compile: the layer keeps another type than validate gives
});

export const later = new ASC({
  validate: parseUserLater, // does not compile: validate returns a promise
  get: readUser,
});

export const laterInline = new ASC({
  validate: async value => await parseUserLater(value), // does not compile: validate returns a promise
  get: readUser,
});

export const nothing = new ASC({
  validate: checkUser, // does not compile: validate returns nothing
  get: readUser,
});

export const schemaItself = new ASC({
  validate: z.object({ id: z.string() }), // does not compile: validate is a function, not a schema
  get: readUser,
});

export const oldSetting = new ASC({ schema: z.string(), get: source }); // does not compile: ASC has no schema setting

export const namedDisagrees = new ASC<string, number>({
  validate: parseUser, // does not compile: the type named and the type of validate differ
  get: readUser,
});

export const namedSource = new ASC<string, number>({ get: source }); // does not compile: the type named and the type of get differ

export const typo = new ASC({
  get: source,
  memory: { tll: 5 }, // does not compile: tll is not a key of memory
});

export const textLimit = new ASC({
  get: source,
  memory: { maxBytes: '50 MB' }, // does not compile: maxBytes is a number
});

export const noGet = new ASC({ layers: [{ set: source }] }); // does not compile: a layer needs get

export const notPromise = new ASC({
  get: (key: string) => key, // does not compile: get returns a Promise
});

await fine.get(42); // does not compile: the key is a string

await fine.set('k', 42); // does not compile: the value is a string

const wrong: number | undefined = await fine.get('k'); // does not compile: get resolves to a string

await users.set('u1', { id: 1 }); // does not compile: the value is a User

const notUser: number | undefined = await users.get('u1'); // does not compile: get resolves to a User

await users.get(42); // does not compile: the key is what the get of the config takes

export { notUser, wrong };
