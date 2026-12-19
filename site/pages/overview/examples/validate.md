## A checked answer {#checked}

A store holds a price that is not a number. asc refuses it, loads the price from the source, and puts that price in the store.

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
