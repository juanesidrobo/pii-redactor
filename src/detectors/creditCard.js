'use strict';

// Candidatos: entre 13 y 19 dígitos, permitiendo espacios, tabs, saltos de
// línea o guiones como separadores. El salto de línea importa: texto
// pegado de un chat o ticket a veces envuelve el número de tarjeta a la
// mitad ("4111 1111 1111\n1111"), y si solo aceptamos espacio/guión se
// detecta la mitad de la tarjeta y la otra mitad queda SIN enmascarar.
const CARD_CANDIDATE_REGEX = /(?<!\d)(?<!\d[\s-])\d(?:[\s-]?\d){12,18}(?![\s-]?\d)/g;

/**
 * Algoritmo de Luhn: valida si una cadena de dígitos podría ser un número
 * de tarjeta real. Filtra números de guía, pedidos o facturas que por
 * casualidad tienen 13-19 dígitos pero NO pasan el checksum.
 */
function luhnCheck(digitsOnly) {
  if (!/^\d{13,19}$/.test(digitsOnly)) return false;
  if (/^(\d)\1+$/.test(digitsOnly)) return false;

  let sum = 0;
  const digits = digitsOnly.split('').reverse();
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

function detectCreditCards(text) {
  const matches = [];
  let match;
  CARD_CANDIDATE_REGEX.lastIndex = 0;
  while ((match = CARD_CANDIDATE_REGEX.exec(text)) !== null) {
    // El separador opcional tras el último dígito puede haber sido
    // capturado por el regex (ej. el espacio antes de la palabra
    // siguiente). Si solo recortamos `value` pero no el span usado para
    // reemplazar en el texto, el placeholder se come ese espacio y las
    // palabras quedan pegadas: "{{CREDIT_CARD_1}}y que..." en vez de
    // "{{CREDIT_CARD_1}} y que...". Por eso el trim se refleja también
    // en `start`/`end`, no solo en `value`.
    const value = match[0];
    const digitsOnly = value.replace(/[\s-]/g, '');

    if (digitsOnly.length < 13 || digitsOnly.length > 19) continue;
    if (!luhnCheck(digitsOnly)) continue; // aquí se descarta la mayoría de falsos positivos

    matches.push({
      type: 'CREDIT_CARD',
      value,
      normalized: digitsOnly,
      start: match.index,
      end: match.index + value.length,
    });
  }
  return matches;
}

module.exports = { detectCreditCards, luhnCheck };
