'use strict';

// One of the two processes that processes.mts starts. It has its own ASC from the built
// package, with the memory layer, and one layer and a source that are kept in the process
// that started it. It makes three gets of one key at the same time.
//
//   node test/real/worker.cjs <folder of the built asc package> <name of this process>
//
// What it sends: "get" for a get of the layer, which is answered with "miss" or
// "hit <value>", "set <value>" for a set of the layer, "source" for a call of the source, and
// "value <value>" at the end, with the value that all three gets resolved to. It then closes
// the channel for the messages, and must end by itself, though that value is in memory for an
// hour.

const assert = require('node:assert/strict');
const path = require('node:path');
const { text } = require('./scenario.cjs');

const { ASC } = require(path.resolve(process.argv[2]));
const name = process.argv[3];

const HIT = 'hit ';

// Each get of the layer waits here for its answer. The answers come in the order of the gets.
const waiting = [];
process.on('message', answer => {
  waiting.shift()(answer);
});

async function send(message) {
  await new Promise((resolve, reject) => {
    process.send(message, error => {
      if (error === null) {
        resolve();
      } else {
        reject(error);
      }
    });
  });
}

const shared = {
  get: async () => {
    const answered = new Promise(resolve => {
      waiting.push(resolve);
    });
    await send('get');
    const answer = await answered;
    // A miss has no value: the list is empty, and its first item is not there.
    return [answer].filter(each => each.startsWith(HIT))[0]?.slice(HIT.length);
  },
  set: async (_key, value) => {
    await send(`set ${value}`);
  },
};

async function source(key) {
  await send('source');
  return `${key} from process ${name}`;
}

async function main() {
  const asc = new ASC({
    validate: text,
    memory: { ttl: 3_600_000 },
    layers: [shared],
    get: source,
  });
  const values = await Promise.all([asc.get('k'), asc.get('k'), asc.get('k')]);
  assert.equal(typeof values[0], 'string');
  assert.deepEqual(values, [values[0], values[0], values[0]]);
  await send(`value ${values[0]}`);
  process.disconnect();
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
  process.disconnect();
});
