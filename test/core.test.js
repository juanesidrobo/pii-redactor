'use strict';

const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const { luhnCheck } = require('../src/detectors/creditCard');
const { detectEmails } = require('../src/detectors/email');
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
const {
  isValidArgentinaDni,
  isValidAustralianTfn,
  isValidCodiceFiscale,
  isValidCurp,
  isValidFrenchNir,
  isValidGermanTaxId,
  isValidJapaneseMyNumber,
  isValidNino,
  isValidSouthAfricanId,
} = require('../src/detectors/nationalIdAdditional');
const { detectAll, redact, restore, validateRestoreText } = require('../src/redact');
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

test('supports IDN email domains while excluding unsupported RFC forms', () => {
  const [email] = detectEmails('Contacto User@mañana.com');
  assert.equal(email.value, 'User@mañana.com');
  assert.equal(email.normalized, 'User@xn--maana-pta.com');
  assert.deepEqual(detectEmails('"john.doe"@example.com user@[192.0.2.1] josé@example.com'), []);
});

test('redacts sentence-final and repeated emails and restores every occurrence', () => {
  const text = 'Mi correo es repeat.user@example.com. Repito: repeat.user@example.com.';
  const result = redact(text);
  assert.equal(result.maskedText, 'Mi correo es {{EMAIL_1}}. Repito: {{EMAIL_2}}.');
  assert.deepEqual(result.entitiesFound, { EMAIL: 2 });
  assert.equal(result.map['{{EMAIL_1}}'], 'repeat.user@example.com');
  assert.equal(result.map['{{EMAIL_2}}'], 'repeat.user@example.com');
  assert.equal(restore(result.maskedText, result.map), text);
});

test('does not extract a valid prefix from malformed dotted domains', () => {
  assert.deepEqual(detectEmails('a@example.com.extra-invalid b@example.com.. c@example.com.invalidtld'), []);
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
  assert.equal(redact('Llámame sin demora al (415) 555-0132').entitiesFound.PHONE, 1);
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
    [isValidCurp, 'GODE561231HDFRRN00', 'GODE561231HDFRRN09'],
    [isValidArgentinaDni, '12.345.678', '123.456.789'],
    [isValidNino, 'AB 12 34 56 C', 'QQ 12 34 56 A'],
    [isValidGermanTaxId, '12345678911', '12345678912'],
    [isValidFrenchNir, '190017505600195', '190017505600194'],
    [isValidCodiceFiscale, 'RSSMRA85T10H501C', 'RSSMRA85T10H501D'],
    [isValidAustralianTfn, '123 456 782', '123 456 789'],
    [isValidJapaneseMyNumber, '1234-5678-9018', '1234-5678-9019'],
    [isValidSouthAfricanId, '9001010008083', '9001010008084'],
  ];
  for (const [validator, valid, invalid] of checks) {
    assert.equal(validator(valid), true);
    assert.equal(validator(invalid), false);
  }
});

test('uses US phone fallback and masks extensions as one entity', () => {
  const result = redact('Call (415) 555-0132 ext. 204');
  assert.equal(result.maskedText, 'Call {{PHONE_1}}');
  assert.equal(result.entities[0].country, 'US');
  assert.equal(result.entities[0].extension, '204');
  assert.equal(result.entities[0].normalized, 'tel:+14155550132;ext=204');
  assert.throws(() => redact('Call 123', { phoneCountry: 'XX' }), /unsupported phone country/);
});

test('handles adversarial structured input without producing invalid spans', () => {
  const text = `${'a'.repeat(100_000)}@${'b'.repeat(1_000)} ${':'.repeat(50_000)} ${'1 '.repeat(20_000)}`;
  const entities = detectAll(text);
  assert.ok(entities.every((entity) => text.slice(entity.start, entity.end) === entity.value));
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

test('includes valid CIDR prefixes but leaves ports outside the IP span', () => {
  const result = redact('Networks 10.0.0.0/8 and [2001:db8::1]:443');
  assert.equal(result.maskedText, 'Networks {{IP_ADDRESS_1}} and [{{IP_ADDRESS_2}}]:443');
  assert.equal(result.entities[0].prefixLength, 8);
  assert.equal(result.entities[1].prefixLength, null);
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
  assert.throws(
    () => validateRestoreText('{{EMAIL_1}} y {{EMAIL_1}}', result.map),
    (error) => error.code === 'duplicate_placeholder',
  );
  assert.doesNotThrow(() => validateRestoreText('Respuesta sin correo', result.map));
});

test('rejects invalid and oversized input', () => {
  assert.throws(() => redact(null), /text must be a string/);
  assert.throws(() => redact('abcd', { maxTextLength: 3 }), /maximum length/);
  assert.throws(() => restore('text', null), /map must be an object/);
});

test('exports loadable n8n node and credential definitions', () => {
  const { PiiRedactor } = require('../nodes/PiiRedactor/PiiRedactor.node');
  const { PiiRedactorApi } = require('../credentials/PiiRedactorApi.credentials');
  const node = new PiiRedactor();
  assert.equal(node.description.name, 'piiRedactor');
  assert.equal(node.description.icon, 'file:pii-redactor-logo.svg');
  assert.equal(existsSync(join(__dirname, '../nodes/PiiRedactor/pii-redactor-logo.svg')), true);
  assert.equal(new PiiRedactorApi().name, 'piiRedactorApi');
});

test('Redis store applies TTL and consumes mappings atomically', async () => {
  const calls = [];
  const client = {
    set: async (...args) => calls.push(['set', ...args]),
    get: async (...args) => {
      calls.push(['get', ...args]);
      return '{"map":{"{{EMAIL_1}}":"ana@example.com"}}';
    },
    eval: async (...args) => {
      calls.push(['eval', ...args]);
      return '{"map":{"{{EMAIL_1}}":"ana@example.com"}}';
    },
  };
  const store = new RedisStore(client);
  await store.saveMapping('tenant-a', 'request-1', { '{{EMAIL_1}}': 'ana@example.com' }, 900);
  const pendingMap = await store.getMapping('tenant-a', 'request-1');
  const map = await store.consumeMapping('tenant-a', 'request-1');
  assert.deepEqual(calls[0], [
    'set',
    'pii-redactor:tenant:tenant-a:map:request-1',
    '{"map":{"{{EMAIL_1}}":"ana@example.com"}}',
    { EX: 900, NX: true },
  ]);
  assert.deepEqual(calls[1], ['get', 'pii-redactor:tenant:tenant-a:map:request-1']);
  assert.equal(calls[2][0], 'eval');
  assert.deepEqual(calls[2][2], {
    keys: ['pii-redactor:tenant:tenant-a:map:request-1'],
    arguments: ['pii-redactor:tenant:tenant-a:idempotency:'],
  });
  assert.deepEqual(pendingMap, { '{{EMAIL_1}}': 'ana@example.com' });
  assert.deepEqual(map, { '{{EMAIL_1}}': 'ana@example.com' });
});
