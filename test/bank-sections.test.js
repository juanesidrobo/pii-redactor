'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { redact, restore } = require('../src/redact');

const CASES = [
  ['PHONE-001', 'Puedes llamarme al +57 300 123 4567 después de las seis.', 'US', 'Puedes llamarme al {{PHONE_1}} después de las seis.', { PHONE: 1 }],
  ['PHONE-002', 'Mi número es 300 123 4567, escríbeme por WhatsApp.', 'CO', 'Mi número es {{PHONE_1}}, escríbeme por WhatsApp.', { PHONE: 1 }],
  ['PHONE-003', 'Mi número es 300 123 4567, escríbeme por WhatsApp.', 'US', 'Mi número es 300 123 4567, escríbeme por WhatsApp.', {}],
  ['PHONE-004', 'Call me at (202) 555-0123 tomorrow morning.', 'US', 'Call me at {{PHONE_1}} tomorrow morning.', { PHONE: 1 }],
  ['PHONE-005', 'My phone number is +1 202 555 0123.', 'CO', 'My phone number is {{PHONE_1}}.', { PHONE: 1 }],
  ['PHONE-006', 'Please call 020 7946 0958 when the order is ready.', 'GB', 'Please call {{PHONE_1}} when the order is ready.', { PHONE: 1 }],
  ['PHONE-007', 'Please call 020 7946 0958 when the order is ready.', 'US', 'Please call 020 7946 0958 when the order is ready.', {}],
  ['PHONE-008', 'Llama al +1 202 555 0123 ext. 204 y pregunta por soporte.', 'US', 'Llama al {{PHONE_1}} y pregunta por soporte.', { PHONE: 1 }],
  ['PHONE-009', 'Puedes llamar al +1 202 555 0123 o al +57 300 123 4567.', 'US', 'Puedes llamar al {{PHONE_1}} o al {{PHONE_2}}.', { PHONE: 2 }],
  ['PHONE-010', 'Mi extensión interna es 1234.', 'CO', 'Mi extensión interna es 1234.', {}],
  ['PHONE-011', 'La reunión será el 30/07/2026 a las 3:00 p. m.', 'CO', 'La reunión será el 30/07/2026 a las 3:00 p. m.', {}],
  ['PHONE-012', 'Quiero consultar el pedido 3001234567.', 'CO', 'Quiero consultar el pedido 3001234567.', {}],
  ['MIX-001', 'Contacta a synthetic.user@example.com al +57 300 123 4567 y responde con mucha amabilidad.', 'CO', 'Contacta a {{EMAIL_1}} al {{PHONE_1}} y responde con mucha amabilidad.', { EMAIL: 1, PHONE: 1 }],
  ['MIX-002', 'Necesito una cotización. Puedes enviarla a purchases@example.com o llamarme al 300 123 4567.', 'CO', 'Necesito una cotización. Puedes enviarla a {{EMAIL_1}} o llamarme al {{PHONE_1}}.', { EMAIL: 1, PHONE: 1 }],
  ['MIX-003', 'Mi pedido no llegó. Mi correo es customer.case@example.com y mi celular es +57 300 123 4567.', 'CO', 'Mi pedido no llegó. Mi correo es {{EMAIL_1}} y mi celular es {{PHONE_1}}.', { EMAIL: 1, PHONE: 1 }],
  ['MIX-004', 'Please send the invoice to billing.test@example.com and call +1 202 555 0123.', 'US', 'Please send the invoice to {{EMAIL_1}} and call {{PHONE_1}}.', { EMAIL: 1, PHONE: 1 }],
  ['MIX-005', 'Nombre de contacto: Cliente de prueba\nCorreo: multiline.user@example.com\nTeléfono: +57 300 123 4567\nPor favor confirma la recepción.\n', 'CO', 'Nombre de contacto: Cliente de prueba\nCorreo: {{EMAIL_1}}\nTeléfono: {{PHONE_1}}\nPor favor confirma la recepción.\n', { EMAIL: 1, PHONE: 1 }],
  ['CARD-001', 'Para la prueba del sistema usa la tarjeta 4242 4242 4242 4242.', 'US', 'Para la prueba del sistema usa la tarjeta {{CREDIT_CARD_1}}.', { CREDIT_CARD: 1 }],
  ['CARD-002', 'Número de prueba: 4242-4242-4242-4242.', 'US', 'Número de prueba: {{CREDIT_CARD_1}}.', { CREDIT_CARD: 1 }],
  ['CARD-003', 'Número de prueba 4242424242424242.', 'US', 'Número de prueba {{CREDIT_CARD_1}}.', { CREDIT_CARD: 1 }],
  ['CARD-004', 'Este número no debe pasar como tarjeta: 4242 4242 4242 4241.', 'US', 'Este número no debe pasar como tarjeta: 4242 4242 4242 4241.', {}],
  ['CARD-005', 'No confundas 1111 1111 1111 1111 con una tarjeta.', 'US', 'No confundas 1111 1111 1111 1111 con una tarjeta.', {}],
  ['CARD-006', 'Tarjeta de prueba:\n4242 4242\n4242 4242\n', 'US', 'Tarjeta de prueba:\n{{CREDIT_CARD_1}}\n', { CREDIT_CARD: 1 }],
  ['CARD-007', 'Usa 4242 4242 4242 4242 y confirma al +1 202 555 0123.', 'US', 'Usa {{CREDIT_CARD_1}} y confirma al {{PHONE_1}}.', { CREDIT_CARD: 1, PHONE: 1 }],
];

for (const [id, text, phoneCountry, expectedMaskedText, expectedEntities] of CASES) {
  test(`${id} matches the documented Redact and Restore contract`, () => {
    const result = redact(text, { phoneCountry });
    assert.equal(result.maskedText, expectedMaskedText);
    assert.deepEqual(result.entitiesFound, expectedEntities);
    assert.equal(restore(result.maskedText, result.map), text);
  });
}
