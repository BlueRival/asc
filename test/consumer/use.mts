// A user's file that loads asc with import. It is type checked, never run.

import ASC, { ASC as NamedASC, type Config, type Schema } from 'asc';
import { z } from 'zod';

const config: Config<{ readonly page: number }, readonly string[]> = {
  schema: z.array(z.string()).readonly(),
  memory: { disabled: true },
  get: async ({ page }) => await Promise.resolve([`item ${String(page)}`]),
};

const cache = new ASC(config);
const same: NamedASC<{ readonly page: number }, readonly string[]> = cache;

const items: readonly string[] | undefined = await same.get({ page: 1 });
console.error(items?.length);

// A schema written by hand around a check of the application, as the README shows it.
interface User {
  readonly id: string;
}

// What a schema is given to check: a value of any type.
type Unchecked = Parameters<Schema<User>['~standard']['validate']>[0];

declare function isUser(value: Unchecked): value is User;
declare function findUser(id: string): Promise<User | undefined>;

const user: Schema<User> = {
  '~standard': {
    version: 1,
    vendor: 'my-app',
    validate: value =>
      isUser(value) ? { value } : { issues: [{ message: 'not a user' }] },
  },
};

const users = new ASC({ schema: user, get: findUser });
const found: User | undefined = await users.get('u1');
console.error(found?.id);
