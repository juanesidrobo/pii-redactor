'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { luhnCheck } = require('../src/detectors/creditCard');
const { isValidIban } = require('../src/detectors/iban');
const {
  isValidAadhaar,
  isValidCanadianSin,
  isValidChineseResidentId,
  isValidChileanRun,
  isValidCpf,
  isValidPesel,
  isValidSpanishId,
  isValidUsSsn,
} = require('../src/detectors/nationalId');
const { detectAll, redact, restore } = require('../src/redact');
const { RedisStore } = require('../src/store/redisStore');

test('detects and normalizes all structured PII types', () => {
  const text = [
    'correo ana+ventas@example.com',
    'teléfono +57 300 123 4567',
    'tarjeta 4111 1111 1111 1111',
    'IP 192.168.1.10',
    'IBAN GB82 WEST 1234 5698 7654 32',
    'cédula 1.234.567.890',
  ].join(', ');
  assert.deepEqual(
    detectAll(text).map((entity) => entity.type),
    ['EMAIL', 'PHONE', 'CREDIT_CARD', 'IP_ADDRESS', 'IBAN', 'NATIONAL_ID'],
  );
});

test('resolves cross-type overlaps without corrupting email text', () => {
  const result = redact('Escribe a user1234567@example.com');
  assert.equal(result.maskedText, 'Escribe a {{EMAIL_1}}');
  assert.deepEqual(result.entitiesFound, { EMAIL: 1 });
});

test('does not detect invalid long numbers or trivial Luhn sequences', () => {
  assert.deepEqual(detectAll('Pedido 1234567890123456, 0000000000000 y 4111 1111 1111 1111 9999'), []);
  assert.equal(luhnCheck('0000000000000'), false);
  assert.equal(luhnCheck('0'), false);
});

test('validates IBAN checksum', () => {
  assert.equal(isValidIban('GB82 WEST 1234 5698 7654 32'), true);
  assert.equal(isValidIban('GB00 WEST 1234 5698 7654 32'), false);
  assert.equal(isValidIban('GB82WEST1234569876543200'), false);
  assert.equal(isValidIban(null), false);
});

test('does not confuse ambiguous acronyms with words in other languages', () => {
  assert.deepEqual(detectAll('El proceso terminó sin 130 692 544 registros.'), []);
  assert.deepEqual(detectAll('The operator can run 12345678-5 checks.'), []);
});

test('validates national identifiers with country-specific algorithms', () => {
  const checks = [
    [isValidUsSsn, '123-45-6789', '666-12-3456'],
    [isValidCanadianSin, '130 692 544', '130 692 545'],
    [isValidSpanishId, '12345678Z', '12345678A'],
    [isValidPesel, '44051401458', '02320803628'],
    [isValidCpf, '529.982.247-25', '111.111.111-11'],
    [isValidChileanRun, '12.345.678-5', '12.345.678-9'],
    [isValidAadhaar, '2345 6789 0124', '2345 6789 0123'],
    [isValidChineseResidentId, '11010519491231002X', '11010519491331002X'],
  ];
  for (const [validator, valid, invalid] of checks) {
    assert.equal(validator(valid), true);
    assert.equal(validator(invalid), false);
  }
});

test('returns exact spans and metadata for international structured PII', () => {
  const text = 'ID DNI 12345678Z; bank GB82 WEST 1234 5698 7654 32; host 2001:db8::1';
  const entities = detectAll(text);
  assert.deepEqual(entities.map(({ type, value, start, end }) => ({ type, value, start, end })), [
    { type: 'NATIONAL_ID', value: '12345678Z', start: 7, end: 16 },
    { type: 'IBAN', value: 'GB82 WEST 1234 5698 7654 32', start: 23, end: 50 },
    { type: 'IP_ADDRESS', value: '2001:db8::1', start: 57, end: 68 },
  ]);
  assert.equal(entities[0].country, 'ES');
  assert.equal(entities[0].documentType, 'DNI_NIE');
  assert.equal(entities[1].country, 'GB');
  assert.equal(entities[2].version, 6);
});

test('avoids collisions with placeholders already present in input', () => {
  const result = redact('Literal {{EMAIL_1}} y correo ana@example.com');
  assert.equal(result.maskedText, 'Literal {{EMAIL_1}} y correo {{EMAIL_2}}');
  assert.equal(result.map['{{EMAIL_2}}'], 'ana@example.com');
});

test('restores exact placeholders and leaves altered ones unchanged', () => {
  const result = redact('Correo ana@example.com');
  assert.equal(restore(result.maskedText, result.map), 'Correo ana@example.com');
  assert.equal(restore('Correo {{EMAIL-1}}', result.map), 'Correo {{EMAIL-1}}');
});

test('rejects invalid and oversized input', () => {
  assert.throws(() => redact(null), /text must be a string/);
  assert.throws(() => redact('abcd', { maxTextLength: 3 }), /maximum length/);
  assert.throws(() => restore('text', null), /map must be an object/);
});

test('exports loadable n8n node and credential definitions', () => {
  const { PiiRedactor } = require('../nodes/PiiRedactor/PiiRedactor.node');
  const { PiiRedactorApi } = require('../credentials/PiiRedactorApi.credentials');
  assert.equal(new PiiRedactor().description.name, 'piiRedactor');
  assert.equal(new PiiRedactorApi().name, 'piiRedactorApi');
});

test('Redis store applies TTL and consumes mappings atomically', async () => {
  const calls = [];
  const client = {
    set: async (...args) => calls.push(['set', ...args]),
    getDel: async (...args) => {
      calls.push(['getDel', ...args]);
      return '{"{{EMAIL_1}}":"ana@example.com"}';
    },
  };
  const store = new RedisStore(client);
  await store.saveMapping('request-1', { '{{EMAIL_1}}': 'ana@example.com' }, 900);
  const map = await store.consumeMapping('request-1');
  assert.deepEqual(calls[0], [
    'set',
    'pii-redactor:map:request-1',
    '{"{{EMAIL_1}}":"ana@example.com"}',
    { EX: 900, NX: true },
  ]);
  assert.deepEqual(calls[1], ['getDel', 'pii-redactor:map:request-1']);
  assert.deepEqual(map, { '{{EMAIL_1}}': 'ana@example.com' });
});
