// A user's file that loads asc with require. It is type checked, never run.

import { ASC, type CacheLayer, type Failure } from 'asc';
import { z } from 'zod';

const userSchema = z.object({ id: z.string(), name: z.string() });

type User = z.infer<typeof userSchema>;

// A layer the user writes, for example in front of Redis.
class RedisLayer implements CacheLayer<string, User> {
  async get(key: string): Promise<User | undefined> {
    return await Promise.resolve(
      key === 'a' ? { id: 'a', name: 'A' } : undefined,
    );
  }

  async set(_key: string, _value: User): Promise<void> {
    await Promise.resolve();
  }
}

const cache = new ASC({
  validate: value => userSchema.parse(value),
  memory: { ttl: 60_000 },
  layers: [new RedisLayer()],
  get: async (id: string): Promise<User> =>
    await Promise.resolve({ id, name: 'from the source' }),
  onError: (error: Error, failure: Failure) => {
    console.error(failure.operation, failure.layer, error.message);
  },
});

async function main(): Promise<void> {
  const user: User | undefined = await cache.get('a');
  console.error(user?.name);
  await cache.set('b', { id: 'b', name: 'B' });
  await cache.clear('b');
}

void main();
