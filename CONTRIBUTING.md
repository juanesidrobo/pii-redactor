# Contributing

Use Node.js 22 or later and npm for development. Clone the repository and run:

```bash
npm ci
npm test
npm run test:fixtures
npm run metrics
npm pack --dry-run
```

For Redis integration, use a disposable Redis 7.4 instance and set `TEST_REDIS_URL` to that instance before running `npm run test:redis`. Without the variable the test is skipped; it must not point to a shared or production store. Run `npm run benchmark` when changing detection performance and report the environment with your results.

Use synthetic data in examples, fixtures, issues, and pull requests. For behavior changes, explain what changes for API or n8n users and add a focused regression test. Keep changes small, and update the relevant guide and changelog when appropriate. Keep `USER_GUIDE.md` available in the npm package.

File regular bugs in GitHub Issues with the version, environment, and a small synthetic example. Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).
