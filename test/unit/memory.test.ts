import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { Memory } from '../../src/memory';
import { sizeOf } from '../../src/size';
import { MockTimers } from './mocks';

// Room for two values of one letter, each under a key of one letter.
const ROOM_FOR_TWO = 2 * sizeOf('"a"', 'x');

async function held(
  memory: Memory<string, string>,
  keys: readonly string[],
): Promise<readonly string[]> {
  const values = await Promise.all(
    keys.map(async key => await memory.get(key)),
  );
  return keys.filter((_key, index) => values[index] !== undefined);
}

describe('Memory', () => {
  it('returns a value it was given until its timer fires', async () => {
    const timers = new MockTimers();
    const memory = new Memory<object, string>(250, timers);

    await memory.set({ id: 1 }, 'value');
    assert.equal(await memory.get({ id: 1 }), 'value');
    assert.deepEqual(timers.waiting, [250]);

    timers.fireAll();
    assert.equal(await memory.get({ id: 1 }), undefined);
  });

  it('starts the time again when a key is set again', async () => {
    const timers = new MockTimers();
    const memory = new Memory<string, string>(250, timers);

    await memory.set('k', 'old');
    await memory.set('k', 'new');

    assert.deepEqual(timers.waiting, [250]);
    assert.equal(await memory.get('k'), 'new');
  });

  it('stops the timer of a key it clears', async () => {
    const timers = new MockTimers();
    const memory = new Memory<string, string>(250, timers);

    await memory.set('k', 'value');
    await memory.clear('k');

    assert.deepEqual(timers.waiting, []);
    assert.equal(await memory.get('k'), undefined);
  });

  it('does nothing when it clears a key it does not have', async () => {
    const memory = new Memory<string, string>(250, new MockTimers());

    await memory.clear('k');
    assert.equal(await memory.get('k'), undefined);
  });

  it('over its limit after a set, drops the value that was used the longest time ago, and stops its timer', async () => {
    const timers = new MockTimers();
    const memory = new Memory<string, string>(250, timers, ROOM_FOR_TWO);

    await memory.set('a', '1');
    await memory.set('b', '2');
    assert.equal(await memory.get('a'), '1');
    await memory.set('c', '3');

    assert.deepEqual(await held(memory, ['a', 'b', 'c']), ['a', 'c']);
    assert.deepEqual(timers.waiting, [250, 250]);
  });

  it('does not keep a value larger than the limit, nor the old value of its key, and drops nothing else', async () => {
    const memory = new Memory<string, string>(
      250,
      new MockTimers(),
      ROOM_FOR_TWO,
    );

    await memory.set('a', '1');
    await memory.set('b', '2');
    await memory.set('b', 'x'.repeat(ROOM_FOR_TWO));

    assert.deepEqual(await held(memory, ['a', 'b']), ['a']);
  });

  it('has the room back of a value that was replaced, cleared or whose time is up', async () => {
    const timers = new MockTimers();
    const memory = new Memory<string, string>(250, timers, ROOM_FOR_TWO);

    await memory.set('a', '1');
    timers.fireAll();
    await memory.set('b', '2');
    await memory.clear('b');
    await memory.set('c', '3');
    await memory.set('c', '4');
    await memory.set('d', '5');

    assert.deepEqual(await held(memory, ['a', 'b', 'c', 'd']), ['c', 'd']);
  });
});
