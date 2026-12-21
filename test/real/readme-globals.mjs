// Mocks of the names that the samples of README.md take from the application around them.
// Node.js loads this file before a sample, with --import. A name the sample declares itself
// hides the mock of the same name.

import { ASC } from 'asc';
import { z } from 'zod';

const stored = new Map();

async function findUser(id) {
  return { id, name: `User ${id}` };
}

function isUser(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.id === 'string' &&
    typeof value.name === 'string'
  );
}

Object.assign(globalThis, {
  ASC,
  z,
  findUser,
  isUser,
  id: '42',
  database: { findUser },
  // A Redis client as the samples use it: get resolves to the text or null.
  redis: {
    get: async key => stored.get(key) ?? null,
    set: async (key, text) => {
      stored.set(key, text);
      return 'OK';
    },
    del: async key => Number(stored.delete(key)),
  },
  users: new ASC({ get: findUser }),
  // A layer of the application, as the sample of new ASC() builds one.
  redisLayer: { get: async () => await Promise.resolve() },
});
