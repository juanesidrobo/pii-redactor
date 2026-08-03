'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createApp } = require('../src/api/app');
const { loadConfig } = require('../src/api/server');
const { MemoryStore } = require('../src/store/memoryStore');
const { PiiRedactor, normalizeBaseUrl } = require('../nodes/PiiRedactor/PiiRedactor.node');

async function withServer(options, run) {
  const app = createApp({
    store: new MemoryStore(),
    apiKeys: { 'client-a': 'a'.repeat(32), 'client-b': 'b'.repeat(32) },
    rateLimitMax: 1000,
    unauthenticatedRateLimitMax: 1000,
    ...options,
  });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

function post(baseUrl, path, body, apiKey = 'a'.repeat(32), headers = {}) {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

test('isolates mappings and idempotency keys between clients', () => withServer({}, async (baseUrl) => {
  const idempotency = { 'x-idempotency-key': 'shared-workflow-id' };
  const first = await (await post(baseUrl, '/v1/redact', { text: 'ana@example.com' }, 'a'.repeat(32), idempotency)).json();
  const second = await (await post(baseUrl, '/v1/redact', { text: 'bob@example.com' }, 'b'.repeat(32), idempotency)).json();
  assert.notEqual(first.requestId, second.requestId);

  const crossTenant = await post(baseUrl, '/v1/restore', {
    requestId: first.requestId,
    text: first.maskedText,
  }, 'b'.repeat(32));
  assert.equal(crossTenant.status, 404);

  const owner = await post(baseUrl, '/v1/restore', {
    requestId: first.requestId,
    text: first.maskedText,
  });
  assert.equal(owner.status, 200);

  const newCycle = await (await post(
    baseUrl,
    '/v1/redact',
    { text: 'ana@example.com' },
    'a'.repeat(32),
    idempotency,
  )).json();
  assert.notEqual(newCycle.requestId, first.requestId);
}));

test('rejects duplicate placeholders without consuming the mapping', () => withServer({}, async (baseUrl) => {
  const redaction = await (await post(baseUrl, '/v1/redact', { text: 'ana@example.com' })).json();
  const duplicate = await post(baseUrl, '/v1/restore', {
    requestId: redaction.requestId,
    text: '{{EMAIL_1}} y {{EMAIL_1}}',
  });
  assert.equal(duplicate.status, 400);
  assert.deepEqual(await duplicate.json(), { error: 'duplicate_placeholder' });

  const retry = await post(baseUrl, '/v1/restore', {
    requestId: redaction.requestId,
    text: '{{EMAIL_1}}',
  });
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).restoredText, 'ana@example.com');
}));

test('handles concurrent idempotent requests without issuing multiple mappings', () => withServer({}, async (baseUrl) => {
  const requests = Array.from({ length: 20 }, () => post(
    baseUrl,
    '/v1/redact',
    { text: 'ana@example.com' },
    'a'.repeat(32),
    { 'x-idempotency-key': 'concurrent-request' },
  ));
  const responses = await Promise.all(requests);
  const bodies = await Promise.all(responses.map((response) => response.json()));
  const requestIds = new Set(bodies.map((body) => body.requestId).filter(Boolean));
  assert.equal(requestIds.size, 1);
  assert.ok(responses.every((response) => [200, 409].includes(response.status)));
}));

test('returns stable errors for malformed and oversized JSON', () => withServer({ bodyLimit: '100b' }, async (baseUrl) => {
  const malformed = await post(baseUrl, '/v1/redact', '{', 'a'.repeat(32));
  assert.equal(malformed.status, 400);
  assert.deepEqual(await malformed.json(), { error: 'invalid_json' });

  const oversized = await post(baseUrl, '/v1/redact', { text: 'x'.repeat(200) });
  assert.equal(oversized.status, 413);
  assert.deepEqual(await oversized.json(), { error: 'payload_too_large' });
}));

test('validates production configuration and unique client credentials', () => {
  const config = loadConfig({
    API_KEYS_JSON: JSON.stringify({ alpha: 'a'.repeat(32), beta: ['b'.repeat(32), 'c'.repeat(32)] }),
    REDIS_URL: 'redis://redis:6379',
  });
  assert.deepEqual(Object.keys(config.apiKeys), ['alpha', 'beta']);
  assert.equal(config.trustProxy, 1);
  assert.throws(() => loadConfig({ API_KEY: 'short', REDIS_URL: 'redis://redis:6379' }), /32/);
  assert.throws(() => loadConfig({
    API_KEYS_JSON: JSON.stringify({ alpha: 'a'.repeat(32), beta: 'a'.repeat(32) }),
    REDIS_URL: 'redis://redis:6379',
  }), /unique/);
});

test('isolates authenticated rate limits and failed authentication limits', () => withServer({
  rateLimitMax: 1,
  unauthenticatedRateLimitMax: 1,
}, async (baseUrl) => {
  const firstClient = await post(baseUrl, '/v1/redact', { text: 'first' }, 'a'.repeat(32));
  const secondClient = await post(baseUrl, '/v1/redact', { text: 'second' }, 'b'.repeat(32));
  const limitedClient = await post(baseUrl, '/v1/redact', { text: 'third' }, 'a'.repeat(32));
  assert.equal(firstClient.status, 200);
  assert.equal(secondClient.status, 200);
  assert.equal(limitedClient.status, 429);

  const invalid = await post(baseUrl, '/v1/redact', { text: 'invalid' }, 'wrong');
  const invalidLimited = await post(baseUrl, '/v1/redact', { text: 'invalid' }, 'wrong');
  assert.equal(invalid.status, 401);
  assert.equal(invalidLimited.status, 429);
}));

test('requires HTTPS for remote n8n credentials', () => {
  assert.equal(normalizeBaseUrl('http://localhost:3000/'), 'http://localhost:3000');
  assert.equal(normalizeBaseUrl('https://pii.example.com/'), 'https://pii.example.com');
  assert.throws(() => normalizeBaseUrl('http://pii.example.com'), /requires HTTPS/);
  assert.throws(() => normalizeBaseUrl('https://user:pass@pii.example.com'), /must not contain credentials/);
  assert.throws(() => normalizeBaseUrl('https://pii.example.com?key=value'), /query or fragment/);
  assert.throws(() => normalizeBaseUrl('https://pii.example.com/#fragment'), /query or fragment/);
  assert.equal(normalizeBaseUrl('https://pii.example.com/api/'), 'https://pii.example.com/api');
});

test('does not leave a mapping if atomic idempotency completion fails', () => {
  const store = new MemoryStore();
  store.saveMappingAndCompleteIdempotency = async () => { throw new Error('simulated Redis failure'); };
  return withServer({ store }, async (baseUrl) => {
    const response = await post(
      baseUrl,
      '/v1/redact',
      { text: 'ana@example.com' },
      'a'.repeat(32),
      { 'x-idempotency-key': 'failed-completion' },
    );
    assert.equal(response.status, 500);
    assert.equal(store.mappings.size, 0);
    assert.equal(store.idempotency.size, 0);
  });
});

test('recovers when Redis applies atomic completion but its response is lost', () => {
  const store = new MemoryStore();
  const complete = store.saveMappingAndCompleteIdempotency.bind(store);
  let loseResponse = true;
  store.saveMappingAndCompleteIdempotency = async (...args) => {
    const result = await complete(...args);
    if (loseResponse) {
      loseResponse = false;
      throw new Error('simulated lost Redis response');
    }
    return result;
  };

  return withServer({ store }, async (baseUrl) => {
    const headers = { 'x-idempotency-key': 'ambiguous-completion' };
    const failed = await post(baseUrl, '/v1/redact', { text: 'ana@example.com' }, 'a'.repeat(32), headers);
    assert.equal(failed.status, 500);

    const retry = await post(baseUrl, '/v1/redact', { text: 'ana@example.com' }, 'a'.repeat(32), headers);
    const redaction = await retry.json();
    assert.equal(retry.status, 200);
    const restored = await post(baseUrl, '/v1/restore', {
      requestId: redaction.requestId,
      text: redaction.maskedText,
    });
    assert.equal(restored.status, 200);
  });
});

test('n8n node never copies original input or raw HTTP errors to output', async () => {
  const original = 'Secret ana@example.com';
  const successContext = {
    getInputData: () => [{ json: { text: original, unrelated: 'private' } }],
    getCredentials: async () => ({ baseUrl: 'https://pii.example.com', apiKey: 'secret' }),
    getNodeParameter: (name) => ({ operation: 'redact', text: original, phoneCountry: 'US', idempotencyKey: '' })[name],
    helpers: {
      httpRequestWithAuthentication: async () => ({
        requestId: 'request-id',
        maskedText: 'Secret {{EMAIL_1}}',
        entitiesFound: { EMAIL: 1 },
        phoneCountry: 'US',
        expiresIn: 900,
      }),
    },
    continueOnFail: () => false,
  };
  const success = await PiiRedactor.prototype.execute.call(successContext);
  assert.equal(JSON.stringify(success).includes('ana@example.com'), false);
  assert.equal(JSON.stringify(success).includes('unrelated'), false);

  const failureContext = {
    ...successContext,
    helpers: { httpRequestWithAuthentication: async () => { throw new Error(`failed with ${original}`); } },
    continueOnFail: () => true,
  };
  const failure = await PiiRedactor.prototype.execute.call(failureContext);
  assert.equal(JSON.stringify(failure).includes('ana@example.com'), false);
  assert.equal(failure[0][0].json.error, 'PII Redactor request failed');
});
