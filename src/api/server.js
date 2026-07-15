'use strict';

const { createApp } = require('./app');
const { createRedisStore } = require('../store/redisStore');

async function main() {
  const apiKey = process.env.API_KEY;
  const redisUrl = process.env.REDIS_URL;
  if (!apiKey) throw new Error('API_KEY is required');
  if (!redisUrl) throw new Error('REDIS_URL is required');

  const { store, client } = await createRedisStore(redisUrl);
  const app = createApp({
    store,
    apiKey,
    ttlSeconds: Number(process.env.PII_TTL_SECONDS || 900),
    defaultPhoneCountry: process.env.DEFAULT_PHONE_COUNTRY || 'US',
    rateLimitMax: Number(process.env.RATE_LIMIT_MAX || 120),
  });
  const port = Number(process.env.PORT || 3000);
  const server = app.listen(port, () => console.info(`PII Redactor listening on port ${port}`));

  const shutdown = async () => {
    server.close();
    await client.quit();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((error) => {
  console.error('Server failed to start:', error.message);
  process.exitCode = 1;
});
