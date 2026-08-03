'use strict';

const { createApp } = require('./app');
const { createRedisStore } = require('../store/redisStore');

const TENANT_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,62}$/;

function parseInteger(name, rawValue, defaultValue, minimum, maximum) {
  const value = rawValue === undefined || rawValue === '' ? defaultValue : Number(rawValue);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${name} must be an integer between ${minimum} and ${maximum}`);
  }
  return value;
}

function parseApiKeys(environment) {
  let apiKeys;
  if (environment.API_KEYS_JSON) {
    try {
      apiKeys = JSON.parse(environment.API_KEYS_JSON);
    } catch {
      throw new Error('API_KEYS_JSON must be a valid JSON object');
    }
  } else if (environment.API_KEY) {
    apiKeys = { default: environment.API_KEY };
  } else {
    throw new Error('API_KEYS_JSON or API_KEY is required');
  }

  if (!apiKeys || typeof apiKeys !== 'object' || Array.isArray(apiKeys)) {
    throw new Error('API_KEYS_JSON must be a JSON object');
  }

  const entries = Object.entries(apiKeys);
  if (entries.length === 0) throw new Error('at least one API key is required');
  const seenKeys = new Set();
  for (const [tenantId, configuredKeys] of entries) {
    if (!TENANT_ID_PATTERN.test(tenantId)) {
      throw new Error(`invalid tenant ID: ${tenantId}`);
    }
    const keys = Array.isArray(configuredKeys) ? configuredKeys : [configuredKeys];
    if (keys.length < 1 || keys.length > 2) {
      throw new Error(`tenant ${tenantId} must have one key, or two keys during rotation`);
    }
    for (const apiKey of keys) {
      if (typeof apiKey !== 'string' || apiKey.length < 32 || apiKey.length > 256) {
        throw new Error(`API key for ${tenantId} must contain between 32 and 256 characters`);
      }
      if (seenKeys.has(apiKey)) throw new Error('API keys must be unique per tenant');
      seenKeys.add(apiKey);
    }
  }
  return apiKeys;
}

function loadConfig(environment = process.env) {
  const bodyLimit = environment.BODY_LIMIT || '256kb';
  const bodyLimitMatch = /^(\d+)(kb|mb)$/i.exec(bodyLimit);
  if (!bodyLimitMatch) throw new Error('BODY_LIMIT must use kb or mb units');
  const bodyLimitBytes = Number(bodyLimitMatch[1]) * (bodyLimitMatch[2].toLowerCase() === 'mb' ? 1_000_000 : 1_000);
  if (bodyLimitBytes < 1_000 || bodyLimitBytes > 1_000_000) {
    throw new Error('BODY_LIMIT must be between 1kb and 1mb');
  }
  if (!environment.REDIS_URL) throw new Error('REDIS_URL is required');

  return {
    apiKeys: parseApiKeys(environment),
    redisUrl: environment.REDIS_URL,
    ttlSeconds: parseInteger('PII_TTL_SECONDS', environment.PII_TTL_SECONDS, 900, 30, 86_400),
    defaultPhoneCountry: environment.DEFAULT_PHONE_COUNTRY || 'US',
    rateLimitMax: parseInteger('RATE_LIMIT_MAX', environment.RATE_LIMIT_MAX, 120, 1, 100_000),
    unauthenticatedRateLimitMax: parseInteger(
      'UNAUTHENTICATED_RATE_LIMIT_MAX',
      environment.UNAUTHENTICATED_RATE_LIMIT_MAX,
      30,
      1,
      10_000,
    ),
    trustProxy: parseInteger('TRUST_PROXY_HOPS', environment.TRUST_PROXY_HOPS, 1, 0, 10),
    maxTextLength: parseInteger('MAX_TEXT_LENGTH', environment.MAX_TEXT_LENGTH, 250_000, 1_000, 1_000_000),
    bodyLimit,
    port: parseInteger('PORT', environment.PORT, 3000, 1, 65_535),
  };
}

async function main() {
  const config = loadConfig();
  const { store, client } = await createRedisStore(config.redisUrl);
  const app = createApp({ store, ...config });
  const server = app.listen(config.port, () => (
    console.info(`PII Redactor listening on port ${config.port}`)
  ));

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    await new Promise((resolve) => server.close(resolve));
    await client.quit();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

if (require.main === module) {
  main().catch((error) => {
    console.error('Server failed to start:', error.message);
    process.exitCode = 1;
  });
}

module.exports = { loadConfig, main, parseApiKeys };
