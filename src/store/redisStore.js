'use strict';

const { createClient } = require('redis');

class RedisStore {
  constructor(client, options = {}) {
    this.client = client;
    this.prefix = options.prefix || 'pii-redactor:';
  }

  async saveMapping(requestId, map, ttlSeconds) {
    await this.client.set(`${this.prefix}map:${requestId}`, JSON.stringify(map), {
      EX: ttlSeconds,
      NX: true,
    });
  }

  async consumeMapping(requestId) {
    const serialized = await this.client.getDel(`${this.prefix}map:${requestId}`);
    return serialized ? JSON.parse(serialized) : null;
  }

  async getIdempotency(key) {
    const serialized = await this.client.get(`${this.prefix}idempotency:${key}`);
    return serialized ? JSON.parse(serialized) : null;
  }

  async saveIdempotency(key, value, ttlSeconds) {
    await this.client.set(`${this.prefix}idempotency:${key}`, JSON.stringify(value), {
      EX: ttlSeconds,
      NX: true,
    });
  }
}

async function createRedisStore(url, options = {}) {
  const client = createClient({ url });
  client.on('error', (error) => console.error('Redis connection error:', error.message));
  await client.connect();
  return { store: new RedisStore(client, options), client };
}

module.exports = { RedisStore, createRedisStore };
