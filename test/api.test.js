'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createApp } = require('../src/api/app');
const { MemoryStore } = require('../src/store/memoryStore');

async function withServer(run) {
  const app = createApp({ store: new MemoryStore(), apiKey: 'test-secret', rateLimitMax: 1000 });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.once('close', resolve));
  }
}

async function post(baseUrl, path, body, headers = {}) {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', connection: 'close', ...headers },
    body: JSON.stringify(body),
  });
}

test('requires an API key', () => withServer(async (baseUrl) => {
  const response = await post(baseUrl, '/v1/redact', { text: 'ana@example.com' });
  assert.equal(response.status, 401);
}));

test('redacts without exposing the map and restores only once', () => withServer(async (baseUrl) => {
  const auth = { 'x-api-key': 'test-secret' };
  const redactionResponse = await post(baseUrl, '/v1/redact', { text: 'Correo ana@example.com' }, auth);
  const redaction = await redactionResponse.json();
  assert.equal(redactionResponse.status, 200);
  assert.equal(redaction.maskedText, 'Correo {{EMAIL_1}}');
  assert.equal('map' in redaction, false);
  assert.equal('entities' in redaction, false);

  const restoreResponse = await post(baseUrl, '/v1/restore', {
    requestId: redaction.requestId,
    text: `Respuesta a ${redaction.maskedText.slice(7)}`,
  }, auth);
  assert.equal((await restoreResponse.json()).restoredText, 'Respuesta a ana@example.com');

  const retry = await post(baseUrl, '/v1/restore', {
    requestId: redaction.requestId,
    text: redaction.maskedText,
  }, auth);
  assert.equal(retry.status, 404);
}));

test('supports safe Redact retries and rejects key reuse with another body', () => withServer(async (baseUrl) => {
  const headers = { 'x-api-key': 'test-secret', 'x-idempotency-key': 'workflow-123' };
  const first = await (await post(baseUrl, '/v1/redact', { text: 'ana@example.com' }, headers)).json();
  const retry = await (await post(baseUrl, '/v1/redact', { text: 'ana@example.com' }, headers)).json();
  assert.equal(retry.requestId, first.requestId);

  const conflict = await post(baseUrl, '/v1/redact', { text: 'otro@example.com' }, headers);
  assert.equal(conflict.status, 409);
}));

test('supports a per-request phone country with US as fallback', () => withServer(async (baseUrl) => {
  const auth = { 'x-api-key': 'test-secret' };
  const british = await post(baseUrl, '/v1/redact', { text: 'Call 020 7946 0958', phoneCountry: 'GB' }, auth);
  const result = await british.json();
  assert.equal(result.maskedText, 'Call {{PHONE_1}}');
  assert.equal(result.phoneCountry, 'GB');

  const invalid = await post(baseUrl, '/v1/redact', { text: 'Call me', phoneCountry: 'XX' }, auth);
  assert.equal(invalid.status, 400);
}));
