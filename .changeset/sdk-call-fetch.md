---
"@redmine-ts/sdk": minor
---

A call option `fetch` sends one call's requests in place of the client's `fetch`. The call still counts against `maxConcurrent`, so `rm.with({ fetch })` gives a derived client that shares the limit.
