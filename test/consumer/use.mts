// A user's file that loads asc with import. It is type checked, never run.

import ASC, {
  ASC as NamedASC,
  type CacheLayer,
  type Config,
  type TrustedConfig,
  type Validate,
  type ValidatedConfig,
} from 'asc';
import { z } from 'zod';

interface User {
  readonly id: string;
  readonly name: string;
}

// What a validate is given to check: a value of any type.
type Unchecked = Parameters<Validate<User>>[0];

// A check the application wrote itself. It returns the user or throws.
declare function parseUser(value: Unchecked): User;
declare function findUser(id: string): Promise<User | undefined>;
// A source that gives what it read, of no type: a parsed JSON text, a row of a database.
declare function readUser(id: string): Promise<Unchecked>;
declare const store: CacheLayer<string, User>;
// A Redis client, as the README uses one.
declare const redis: {
  get(key: string): Promise<string | null>;
  set(key: string, text: string, mode: 'EX', seconds: number): Promise<string>;
  del(key: string): Promise<number>;
};

// A layer written as a class, as the README shows it. The class says which layer it is, so
// the compiler checks each method where it is written.
class RedisUsers implements CacheLayer<string, User> {
  async get(id: string): Promise<User | undefined> {
    const text = await redis.get(`user:${id}`);
    return text === null ? undefined : parseUser(JSON.parse(text));
  }

  async set(id: string, value: User): Promise<void> {
    await redis.set(`user:${id}`, JSON.stringify(value), 'EX', 300);
  }

  async clear(id: string): Promise<void> {
    await redis.del(`user:${id}`);
  }
}

// One function that makes a layer for any type of value, as the README shows it. The return
// type gives the types of the key and the value inside each method. The README returns what
// JSON.parse gives and leaves the check to validate; this file may not hand on a value of
// any type, so it takes the check as an argument.
function redisLayer<V>(
  prefix: string,
  seconds: number,
  parse: (value: Unchecked) => V,
): CacheLayer<string, V> {
  return {
    get: async key => {
      const text = await redis.get(`${prefix}:${key}`);
      return text === null ? undefined : parse(JSON.parse(text));
    },
    set: async (key, value) => {
      await redis.set(`${prefix}:${key}`, JSON.stringify(value), 'EX', seconds);
    },
    clear: async key => {
      await redis.del(`${prefix}:${key}`);
    },
  };
}

// A layer that is only read has get and nothing else.
const readOnly: CacheLayer<string, User> = { get: findUser };

const withOwnLayers = new ASC({
  layers: [new RedisUsers(), redisLayer('user', 300, parseUser), readOnly],
  get: findUser,
});
const fromOwnLayers: User | undefined = await withOwnLayers.get('u1');

// The same layers with validate, as the README passes them. The type of a value is named
// for the function, and the key is given its type in the get of the config.
const checkedOwnLayers = new ASC({
  validate: parseUser,
  layers: [new RedisUsers(), redisLayer<User>('user', 300, parseUser)],
  get: async (id: string) => await readUser(id),
});
const fromCheckedOwnLayers: User | undefined = await checkedOwnLayers.get('u1');

// A validate written in place, with a layer that has set.
const inPlace = new ASC({
  validate: value => parseUser(value),
  layers: [new RedisUsers()],
  get: async (id: string) => await readUser(id),
});
const fromInPlace: User | undefined = await inPlace.get('u1');

// A layer may take more than the cache gives it: a set for every value with an id, and keys
// that are a string or a number. The types of the cache are named, so the layer does not
// give the type of the key.
class AnyRecord implements CacheLayer<string | number, User> {
  async get(id: string | number): Promise<User | undefined> {
    return await findUser(String(id));
  }

  async set(
    id: string | number,
    value: { readonly id: string },
  ): Promise<void> {
    await redis.set(`record:${String(id)}`, value.id, 'EX', 300);
  }
}
const widerLayer = new ASC<string, User>({
  layers: [new AnyRecord()],
  get: findUser,
});
const fromWiderLayer: User | undefined = await widerLayer.get('u1');

// A method of a layer can be replaced, for example to count its calls.
const counted: CacheLayer<string, User> = new RedisUsers();
const plainGet = counted.get;
counted.get = async id => await plainGet(id);
delete counted.clear;

// Without validate: the get of the config gives the type of a value.
const trusted = new ASC({ layers: [store], get: findUser });
const fromTrusted: User | undefined = await trusted.get('u1');
await trusted.set('u1', { id: 'u1', name: 'A' });

// With validate: validate gives the type of a value, whatever the source resolves to.
const checked = new ASC({
  validate: parseUser,
  layers: [store],
  get: readUser,
});
const fromChecked: User | undefined = await checked.get('u1');
await checked.set('u1', { id: 'u1', name: 'A' });

// With validate and a source that already has the type.
const both = new ASC({ validate: parseUser, get: findUser });
const fromBoth: User | undefined = await both.get('u1');

// With validate and only layers.
const layersOnly = new ASC({ validate: parseUser, layers: [store] });
const fromLayers: User | undefined = await layersOnly.get('u1');

// With only layers and no validate, nothing gives the type: the user names it.
const named = new ASC<string, User>({ layers: [store] });
const fromNamed: User | undefined = await named.get('u1');

// A schema library in one line: the parse of zod returns the value or throws.
const userSchema = z.object({ id: z.string(), name: z.string() });
const withZod = new ASC({
  validate: value => userSchema.parse(value),
  get: readUser,
});
const fromZod: z.infer<typeof userSchema> | undefined = await withZod.get('u1');
const key: Parameters<typeof withZod.get>[0] = 'the key is a string';

// A validate written by hand, as the README shows it.
declare function isUser(value: Unchecked): value is User;

function user(value: Unchecked): User {
  if (!isUser(value)) {
    throw new TypeError('not a user');
  }
  return value;
}

const byHand = new ASC({ validate: user, get: findUser });
const fromByHand: User | undefined = await byHand.get('u1');

// A config that is typed before it is passed, with and without validate.
const config: Config<{ readonly page: number }, readonly string[]> = {
  memory: { disabled: true },
  get: async ({ page }) => await Promise.resolve([`item ${String(page)}`]),
};
const validated: Config<string, User> = { validate: parseUser, get: readUser };

const cache = new ASC(config);
const same: NamedASC<{ readonly page: number }, readonly string[]> = cache;
const users: NamedASC<string, User> = new ASC(validated);

// A function that hands a config on takes one of the two kinds of config.
function trustedCache<K, V>(given: TrustedConfig<K, V>): NamedASC<K, V> {
  return new ASC(given);
}
function validatedCache<K, V>(given: ValidatedConfig<K, V>): NamedASC<K, V> {
  return new ASC(given);
}
const handedOn: NamedASC<string, User>[] = [
  trustedCache({ get: findUser }),
  validatedCache({ validate: parseUser, get: readUser }),
];

// A config of either kind, as a function returns it, is passed as the kind it is.
declare function loadConfig(): Config<string, User>;
const loaded = loadConfig();
const fromLoaded: NamedASC<string, User> =
  loaded.validate === undefined ? new ASC(loaded) : new ASC(loaded);

const items: readonly string[] | undefined = await same.get({ page: 1 });
console.error(
  items?.length,
  fromTrusted?.id,
  fromChecked?.id,
  fromBoth?.id,
  fromLayers?.id,
  fromNamed?.id,
  fromZod?.id,
  fromByHand?.id,
  fromOwnLayers?.id,
  fromCheckedOwnLayers?.id,
  fromInPlace?.id,
  fromWiderLayer?.id,
  key,
  users,
  handedOn,
  fromLoaded,
);
