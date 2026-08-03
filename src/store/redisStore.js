'use strict';

const { createClient } = require('redis');

class RedisStore {
  constructor(client, options = {}) {
    this.client = client;
    this.prefix = options.prefix || 'pii-redactor:';
  }

  mappingKey(tenantId, requestId) {
    return `${this.prefix}tenant:${tenantId}:map:${requestId}`;
  }

  idempotencyKey(tenantId, key) {
    return `${this.prefix}tenant:${tenantId}:idempotency:${key}`;
  }

  async saveMapping(tenantId, requestId, map, ttlSeconds, idempotencyKey = null) {
    const record = idempotencyKey ? { map, idempotencyKey } : { map };
    await this.client.set(this.mappingKey(tenantId, requestId), JSON.stringify(record), {
      EX: ttlSeconds,
      NX: true,
    });
  }

  async getMapping(tenantId, requestId) {
    const serialized = await this.client.get(this.mappingKey(tenantId, requestId));
    return serialized ? JSON.parse(serialized).map : null;
  }

  async consumeMapping(tenantId, requestId) {
    const serialized = await this.client.eval(
      "local value = redis.call('GETDEL', KEYS[1]); if not value then return false end; local record = cjson.decode(value); if record.idempotencyKey then redis.call('DEL', ARGV[1] .. record.idempotencyKey) end; return value",
      {
        keys: [this.mappingKey(tenantId, requestId)],
        arguments: [`${this.prefix}tenant:${tenantId}:idempotency:`],
      },
    );
    return serialized ? JSON.parse(serialized).map : null;
  }

  async deleteMapping(tenantId, requestId) {
    await this.client.del(this.mappingKey(tenantId, requestId));
  }

  async reserveIdempotency(tenantId, key, bodyHash, ttlSeconds) {
    const reservation = JSON.stringify({ status: 'processing', bodyHash });
    const existing = await this.client.eval(
      "local value = redis.call('GET', KEYS[1]); if value then return value end; redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2]); return ''",
      {
        keys: [this.idempotencyKey(tenantId, key)],
        arguments: [reservation, String(ttlSeconds)],
      },
    );
    return existing ? JSON.parse(existing) : null;
  }

  async saveMappingAndCompleteIdempotency(
    tenantId,
    requestId,
    map,
    ttlSeconds,
    idempotencyKey,
    bodyHash,
    response,
  ) {
    const reservation = JSON.stringify({ status: 'processing', bodyHash });
    const completed = JSON.stringify({ status: 'complete', bodyHash, response });
    const mapping = JSON.stringify({ map, idempotencyKey });
    const result = await this.client.eval(
      "if redis.call('GET', KEYS[2]) ~= ARGV[1] or redis.call('EXISTS', KEYS[1]) == 1 then return 0 end; redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[4]); redis.call('SET', KEYS[2], ARGV[3], 'EX', ARGV[4]); return 1",
      {
        keys: [this.mappingKey(tenantId, requestId), this.idempotencyKey(tenantId, idempotencyKey)],
        arguments: [reservation, mapping, completed, String(ttlSeconds)],
      },
    );
    return result === 1;
  }

  async releaseIdempotency(tenantId, key, bodyHash) {
    const reservation = JSON.stringify({ status: 'processing', bodyHash });
    await this.client.eval(
      "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end; return 0",
      {
        keys: [this.idempotencyKey(tenantId, key)],
        arguments: [reservation],
      },
    );
  }

  async isReady() {
    return await this.client.ping() === 'PONG';
  }
}

async function createRedisStore(url, options = {}) {
  const client = createClient({ url });
  client.on('error', (error) => console.error('Redis connection error:', error.message));
  await client.connect();
  return { store: new RedisStore(client, options), client };
}

module.exports = { RedisStore, createRedisStore };
