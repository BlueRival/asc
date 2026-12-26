## Three Requests for the Same Price {#example}

Three callers ask for the price of tea at the same time. All three get the price, but `loads` only goes up once. The cache keeps the price in memory for a minute.

```javascript Example of asc
import ASC from 'asc';

let loads = 0;
const prices = new ASC({
  memory: { ttl: 60_000 },
  get: async item => {
    loads += 1;
    return { item, price: 12 };
  },
});

await Promise.all([prices.get('tea'), prices.get('tea'), prices.get('tea')]);

console.log(loads);
// 1
```
