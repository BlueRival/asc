// A user's file that loads asc with import. It is type checked, never run.

import ASC, { ASC as NamedASC, type Config } from 'asc';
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
