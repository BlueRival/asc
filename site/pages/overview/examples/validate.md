## Replacing an Invalid Price {#validated}

The cache holds the price of tea as the string `'twelve'`. The `validate` function expects a number, so asc gets `12` from the source. Both lines print `12` because asc also replaces the string in the cache.

```javascript Example of asc with validate
import ASC from 'asc';

const store = new Map([['tea', 'twelve']]);

const prices = new ASC({
  validate: price => {
    if (typeof price !== 'number') throw new TypeError('a price is a number');
    return price;
  },
  layers: [
    {
      get: async item => store.get(item),
      set: async (item, price) => {
        store.set(item, price);
      },
    },
  ],
  get: async () => 12,
});

console.log(await prices.get('tea'));
console.log(store.get('tea'));
// 12
// 12
```
