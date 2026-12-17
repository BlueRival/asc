'use strict';

// What a user of ASC does, run against the built package by app.cjs and app.mjs. Each
// check throws when the package does something else.

const assert = require('node:assert/strict');

// A schema written by hand to the Standard Schema interface: ASC needs no particular
// schema library.
const text = {
  '~standard': {
    version: 1,
    vendor: 'asc-real-run',
    validate: value =>
      typeof value === 'string'
        ? { value }
        : { issues: [{ message: 'not a string' }] },
  },
};

function mapLayer(stored) {
  return {
    get: async key => {
      await Promise.resolve();
      return stored.get(key);
    },
    set: async (key, value) => {
      await Promise.resolve();
      stored.set(key, value);
    },
    clear: async key => {
      await Promise.resolve();
      stored.delete(key);
    },
  };
}

function source(asked) {
  return async key => {
    await Promise.resolve();
    asked.push(key);
    return `${key} from the source`;
  };
}

async function getSetClear(ASC) {
  const stored = new Map([['bad', 42]]);
  const asked = [];
  const failures = [];
  const asc = new ASC({
    schema: text,
    // An hour: the process still exits at once, which run.mts checks.
    memory: { ttl: 3_600_000 },
    layers: [mapLayer(stored)],
    get: source(asked),
    onError: (error, failure) => {
      failures.push({ ...failure, message: error.message });
    },
  });

  const both = await Promise.all([asc.get('k'), asc.get('k')]);
  assert.deepEqual(both, ['k from the source', 'k from the source']);
  assert.deepEqual(asked, ['k']);
  assert.equal(stored.get('k'), 'k from the source');
  stored.delete('k');
  assert.equal(await asc.get('k'), 'k from the source');
  assert.deepEqual(asked, ['k']);

  await asc.set('s', 'x');
  assert.equal(stored.get('s'), 'x');
  assert.equal(await asc.get('s'), 'x');
  await asc.clear('s');
  assert.equal(stored.has('s'), false);
  assert.equal(await asc.get('s'), 's from the source');

  assert.equal(await asc.get('bad'), 'bad from the source');
  assert.deepEqual(failures, [
    {
      operation: 'get',
      layer: 0,
      message: 'The value does not match the schema: not a string',
    },
  ]);
  assert.equal(stored.get('bad'), 'bad from the source');

  await assert.rejects(asc.set('n', 42), /does not match the schema/u);
  assert.equal(stored.has('n'), false);
  assert.throws(() => new ASC({ get: source([]) }), /schema/u);
}

async function expiry(ASC) {
  const asked = [];
  const asc = new ASC({
    schema: text,
    memory: { ttl: 20 },
    get: source(asked),
  });
  await asc.get('t');
  await asc.get('t');
  assert.deepEqual(asked, ['t']);
  // Node.js runs timers in the order they are due. The entry's timer of 20 ms started
  // before this one of 200 ms, so it has run when this one resolves.
  await new Promise(resolve => {
    setTimeout(resolve, 200);
  });
  await asc.get('t');
  assert.deepEqual(asked, ['t', 't']);
}

async function scenario(ASC) {
  await getSetClear(ASC);
  await expiry(ASC);
}

module.exports = { scenario };
