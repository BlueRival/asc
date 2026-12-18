// The entry point for import. Node.js gives an import of a CommonJS file the whole module
// as its default, so without this file `import ASC from 'asc'` would not be the class. This
// file hands on the one class that require() also gets.

import { ASC } from './index.js';

export { ASC };
export default ASC;
export type {
  CacheLayer,
  Config,
  Failure,
  MemoryConfig,
  OnError,
  Operation,
  TrustedConfig,
  ValidatedConfig,
  Cancel,
  Timers,
  Validate,
} from './index.js';
