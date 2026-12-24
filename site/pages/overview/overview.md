## Overview {#points}

### One Lookup per Key

When several callers request the same key at the same time, asc loads it once and returns the result to all of them.

### Multiple Cache Layers

You can put memory in front of Redis, Memcached or DynamoDB, and put your database behind them. You write the functions that read and write each one.

### Automatic Backfill

When asc finds a value in a slower layer, it copies the value into the faster layers in front of it.

### Response Validation

You can give asc a validation function, written by hand or with Zod or a similar library. When a layer returns an invalid value, asc tries the next layer and overwrites the invalid value.

### No Dependencies

asc has no runtime dependencies.
