## Validated Response {#validated}

The cache layer holds an invalid price: text instead of a number. asc rejects it, loads the price from the source, and overwrites the invalid entry.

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
