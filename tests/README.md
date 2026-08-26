# End-to-end suites

Plain `.mjs` files run against a **live API** with real tokens over real HTTP,
rather than mocking. Start the stack, seed it, then run them:

```bash
npm run seed --prefix server
node src/index.js --prefix server     # or npm run dev --prefix server
node tests/core.e2e.mjs
node tests/nudge.e2e.mjs
```

Two habits worth keeping when adding to these:

- **Prove the check you think you are proving.** A cross-tenant test using an
  account that lacks the permission fails on the permission before the tenant
  check ever runs, and proves nothing. Give the other tenant a role that *can*
  act, then assert the 404.
- **Assert on keys, not counts.** `definitions.length === 5` fails the day a
  template is added and tells you nothing about what broke.
