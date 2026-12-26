## Overview {#points}

### One Lookup per Key

While asc looks up a key, other callers asking for the same key share the result. If you call `set()` or `clear()` for that key, new requests no longer share the lookup that was already running.

### Multiple Cache Layers

You can have asc check memory first, then Redis, Memcached or DynamoDB, then your database. You supply `get` for your database and each cache layer you add. You supply `set` for each layer you want asc to update.

### Automatic Backfill

When asc finds a value in a slower layer, it tries to copy the value into each faster layer that has `set`. If the same process calls `set()` or `clear()` for that key during the lookup, asc returns the value without copying it.

### Response Validation

You can write your own `validate` function or use Zod or a similar library. If a cached value fails validation, asc tries the next layer. Once asc finds a valid value, it tries to replace the invalid one.

### No Runtime Dependencies

You don't need any other packages to run asc.
