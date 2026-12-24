'use strict';

// What a user of ASC does, run against the built package by app.cjs and app.mjs. Each
// check throws when the package does something else.

const assert = require('node:assert/strict');

// What the validate of this application throws: an error class of its own.
class NotText extends Error {}

// A validate written by hand: ASC needs no schema library.
function text(value) {
  if (typeof value !== 'string') {
    throw new NotText('not a string');
  }
  return value;
}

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
  const asc = new ASC({
    validate: text,
    // An hour: the process still exits at once, which run.mts checks.
    memory: { ttl: 3_600_000 },
    layers: [mapLayer(stored)],
    get: source(asked),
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

  // A value in a layer that validate refuses: the source answers, and its value replaces it.
  assert.equal(await asc.get('bad'), 'bad from the source');
  assert.equal(stored.get('bad'), 'bad from the source');

  // The error is the one validate threw, of its class, not an error of ASC.
  await assert.rejects(asc.set('n', 42), NotText);
  assert.equal(stored.has('n'), false);
}

// A layer that throws or holds a bad value does not have the key. Only the source can
// fail a get: with what it threw, itself.
async function failures(ASC) {
  const down = new Error('the source is down');
  const broken = {
    get: async () => {
      await Promise.resolve();
      throw new Error('the layer is down');
    },
  };
  const layers = [broken, mapLayer(new Map([['bad', 42]]))];
  const failing = new ASC({
    validate: text,
    layers,
    get: async () => {
      await Promise.resolve();
      throw down;
    },
  });
  const empty = new ASC({
    validate: text,
    layers,
    get: async () => {
      await Promise.resolve();
    },
  });
  const alone = new ASC({ validate: text, layers });

  await assert.rejects(failing.get('bad'), thrown => thrown === down);
  assert.equal(typeof (await empty.get('bad')), 'undefined');
  assert.equal(typeof (await alone.get('bad')), 'undefined');
}

// A validate that returns a promise is refused where it is used: in set and in get.
async function asyncValidate(ASC) {
  const asc = new ASC({
    validate: async value => await Promise.resolve(text(value)),
    get: source([]),
  });
  const refused = {
    name: 'TypeError',
    message:
      'validate returned a promise. It must return the value itself, at once.',
  };

  await assert.rejects(asc.set('k', 'v'), refused);
  await assert.rejects(asc.get('k'), refused);
}

// Without validate, ASC checks no value: it keeps and returns what it is given.
async function unchecked(ASC) {
  const stored = new Map([['odd', 42]]);
  const asc = new ASC({ layers: [mapLayer(stored)], get: source([]) });

  assert.equal(await asc.get('odd'), 42);
  await asc.set('n', 42);
  assert.equal(stored.get('n'), 42);
}

function refusedConfigs(ASC) {
  assert.throws(() => new ASC({}), /has no layer to get a value from/u);
  assert.throws(
    () => new ASC({ schema: {}, get: source([]) }),
    /schema: ASC has no such setting/u,
  );
  assert.throws(
    () => new ASC({ validate: {}, get: source([]) }),
    /validate: expected a function/u,
  );
}

async function expiry(ASC) {
  const asked = [];
  const asc = new ASC({
    validate: text,
    memory: { ttl: 1 },
    get: source(asked),
  });
  // Node.js runs no timer between these two gets, however slow the machine is: nothing in
  // them waits for more than a promise.
  await asc.get('t');
  await asc.get('t');
  assert.deepEqual(asked, ['t']);
  // Node.js promises neither when a timer runs nor in which order timers run. So this waits
  // for what the timer of the entry causes, not for time: it gets the key until the source
  // is asked again. Each round lets Node.js run its timers. With a package that never drops
  // the entry this does not end, and the script that started the app stops it.
  while (asked.length < 2) {
    await new Promise(resolve => {
      setImmediate(resolve);
    });
    await asc.get('t');
  }
  // The value that came after the expiry is in memory in its turn.
  await asc.get('t');
  assert.deepEqual(asked, ['t', 't']);
}

// With a limit, a set removes the value used the longest time ago, from memory only.
async function memoryLimit(ASC) {
  const asked = [];
  const asc = new ASC({
    validate: text,
    // Room for two of the values below, and not for three.
    memory: { ttl: 3_600_000, maxBytes: 25_000 },
    get: source(asked),
  });
  const large = 'x'.repeat(10_000);

  await asc.set('a', large);
  await asc.set('b', large);
  await asc.get('a');
  await asc.set('c', large);

  assert.equal(await asc.get('a'), large);
  assert.equal(await asc.get('c'), large);
  assert.deepEqual(asked, []);
  assert.equal(await asc.get('b'), 'b from the source');
}

async function scenario(ASC) {
  await getSetClear(ASC);
  await asyncValidate(ASC);
  await unchecked(ASC);
  await failures(ASC);
  refusedConfigs(ASC);
  await expiry(ASC);
  await memoryLimit(ASC);
}

module.exports = { scenario, text };
