'use strict';

const {
  electronicFormatIBAN,
  getCountrySpecifications,
  isValidIBAN,
} = require('ibantools');

const IBAN_START_REGEX = /(?<![A-Z0-9])[A-Z]{2}\d{2}/gi;
const COUNTRY_SPECS = getCountrySpecifications();

function normalizeIban(value) {
  if (typeof value !== 'string') return '';
  return (electronicFormatIBAN(value) || '').toUpperCase();
}

function isValidIban(value) {
  const compact = normalizeIban(value);
  return isValidIBAN(compact);
}

function readIbanAt(text, start, expectedLength) {
  let compactLength = 0;
  let end = start;

  while (end < text.length && compactLength < expectedLength) {
    const char = text[end];
    if (/[A-Z0-9]/i.test(char)) compactLength++;
    else if (char !== ' ' && char !== '-') break;
    end++;
  }

  if (compactLength !== expectedLength) return null;
  const value = text.slice(start, end).trimEnd();
  if (/[A-Z0-9]/i.test(text[start + value.length] || '')) return null;
  return value;
}

function detectIbans(text) {
  const matches = [];
  IBAN_START_REGEX.lastIndex = 0;

  for (const match of text.matchAll(IBAN_START_REGEX)) {
    const country = match[0].slice(0, 2).toUpperCase();
    const expectedLength = COUNTRY_SPECS[country]?.chars;
    if (!expectedLength) continue;

    const value = readIbanAt(text, match.index, expectedLength);
    if (!value || !isValidIban(value)) continue;
    matches.push({
      type: 'IBAN',
      value,
      normalized: normalizeIban(value),
      country,
      start: match.index,
      end: match.index + value.length,
    });
  }
  return matches;
}

module.exports = { detectIbans, isValidIban, normalizeIban };
