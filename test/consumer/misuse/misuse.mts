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
declare function findUser(id: string): Promise<User | undefined>;
declare const numbers: CacheLayer<string, number>;

// An Admin is a User, so a layer that only takes an Admin does not take every User.
interface Admin extends User {
  readonly rights: readonly string[];
}

declare const admins: CacheLayer<string, Admin>;
declare const textKeys: CacheLayer<string, User>;
declare const anyKey: CacheLayer<string | number, User>;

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

// Layers that say they are a CacheLayer<string, User> and are not.
export class WrongValue implements CacheLayer<string, User> {
  // prettier-ignore
  async get(key: string): Promise<number | undefined> { // does not compile: get resolves to a number, not a User
    return await Promise.resolve(key.length);
  }
}

export class WrongSet implements CacheLayer<string, User> {
  async get(id: string): Promise<User | undefined> {
    return await Promise.resolve({ id });
  }

  // prettier-ignore
  async set(_id: string, _value: number): Promise<void> { // does not compile: set takes a User, not a number
    await Promise.resolve();
  }
}

export class WrongKey implements CacheLayer<string, User> {
  // prettier-ignore
  async get(id: number): Promise<User | undefined> { // does not compile: the key is a string, not a number
    return await Promise.resolve({ id: String(id) });
  }
}

export class NotAsync implements CacheLayer<string, User> {
  // prettier-ignore
  get(id: string): User | undefined { // does not compile: get returns a promise
    return { id };
  }
}

export const wrongObject: CacheLayer<string, User> = {
  get: async id => await Promise.resolve(id), // does not compile: get resolves to a string, not a User
  clear: 'all', // does not compile: clear is a function
};

export class NarrowSet implements CacheLayer<string, User> {
  async get(id: string): Promise<User | undefined> {
    return await findUser(id);
  }

  // prettier-ignore
  async set(_id: string, value: Admin): Promise<void> { // does not compile: set takes every User, not only an Admin
    await Promise.resolve(value.rights);
  }
}

export const narrowKey: CacheLayer<string | number, User> = textKeys; // does not compile: the layer takes a string, not every key

export const narrowNamed = new ASC<string, User>({ layers: [admins] }); // does not compile: the layer keeps an Admin, not every User

export const narrowChecked = new ASC({
  validate: value => parseUser(value),
  layers: [admins], // does not compile: the layer keeps an Admin, not every User
});

export const fewerKeys = new ASC({ layers: [anyKey], get: findUser }); // does not compile: get takes a string, not every key of the layer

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
