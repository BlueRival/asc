'use strict';

// Loads the built package with require and runs scenario.cjs.
//
//   node test/real/app.cjs <folder of the built asc package>
//
// Prints "require ok" when every check passed. The process then ends by itself, though a
// value is still in memory: the timers of ASC do not keep it running.

const path = require('node:path');
const { scenario } = require('./scenario.cjs');

const { ASC } = require(path.resolve(process.argv[2]));

async function main() {
  await scenario(ASC);
  console.log('require ok');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
