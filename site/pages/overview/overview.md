## Overview {#points}

### Asks once

When many callers want the same thing at the same time, asc loads it once and gives all of them the answer.

### Works in layers

You can put memory in front of Redis, Memcached or DynamoDB, and put your database behind them. You write the functions that read and write each one.

### Fills itself

When asc finds the answer in a slow layer, it puts a copy in the faster layers in front of it.

### Checks every answer

You give asc a function that checks an answer. You write it by hand, or with Zod or a similar library. When a layer returns something else, asc asks the next layer and replaces the bad answer.

### Needs nothing else

asc installs no other package.
