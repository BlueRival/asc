// The size of a value in the memory layer, for its limit.

import { serialize } from 'node:v8';
import type { Unchecked } from './validate';

// What Node.js uses for an entry besides its key and value: the entry, its place in the map,
// and its timer. Measured on Node.js 26: 380 to 450 bytes.
const ENTRY_BYTES = 400;

/**
 * About how many bytes a value takes under its key: the length of both as Node.js writes them
 * to send them to another thread. Infinity for a value that cannot be written that way, such as one with a
 * function in it.
 */
export function sizeOf(id: string, value: Unchecked): number {
  try {
    return ENTRY_BYTES + Buffer.byteLength(id) + serialize(value).byteLength;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}
