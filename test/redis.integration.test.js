'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createRedisStore } = require('../src/store/redisStore');

const redisUrl = process.env.TEST_REDIS_URL;

test('Redis atomically isolates, reserves, completes and consumes data', {
  skip: redisUrl ? false : 'TEST_REDIS_URL is not configured',
}, async () => {
  const prefix = `pii-redactor-test:${Date.now()}:${Math.random()}:`;
  const { store, client } = await createRedisStore(redisUrl, { prefix });
  try {
    const map = { '{{EMAIL_1}}': 'ana@example.com' };
    await store.saveMapping('tenant-a', 'request-1', map, 30);
    assert.deepEqual(await store.getMapping('tenant-a', 'request-1'), map);
    assert.equal(await store.getMapping('tenant-b', 'request-1'), null);
    assert.deepEqual(await store.consumeMapping('tenant-a', 'request-1'), map);
    assert.equal(await store.consumeMapping('tenant-a', 'request-1'), null);

    const reservations = await Promise.all(Array.from({ length: 20 }, () => (
      store.reserveIdempotency('tenant-a', 'same-key', 'body-hash', 30)
    )));
    assert.equal(reservations.filter((value) => value === null).length, 1);
    assert.ok(reservations.filter(Boolean).every((value) => value.status === 'processing'));

    const response = { requestId: 'request-1' };
    assert.equal(await store.saveMappingAndCompleteIdempotency(
      'tenant-a',
      'request-2',
      map,
      30,
      'same-key',
      'body-hash',
      response,
    ), true);
    assert.deepEqual(
      await store.reserveIdempotency('tenant-a', 'same-key', 'body-hash', 30),
      { status: 'complete', bodyHash: 'body-hash', response },
    );

    assert.deepEqual(await store.consumeMapping('tenant-a', 'request-2'), map);
    assert.equal(
      await store.reserveIdempotency('tenant-a', 'same-key', 'body-hash', 30),
      null,
    );
    await store.releaseIdempotency('tenant-a', 'same-key', 'body-hash');
    assert.equal(
      await store.reserveIdempotency('tenant-a', 'same-key', 'body-hash', 30),
      null,
    );
    assert.equal(await store.isReady(), true);
  } finally {
    const keys = await client.keys(`${prefix}*`);
    if (keys.length > 0) await client.del(keys);
    await client.quit();
  }
});
