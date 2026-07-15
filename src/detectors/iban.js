'use strict';

const IBAN_CANDIDATE_REGEX = /(?<![A-Z0-9])[A-Z]{2}\d{2}(?:[ -]?[A-Z0-9]){11,30}(?![ -]?[A-Z0-9])/gi;

function isValidIban(value) {
  const compact = value.replace(/[ -]/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(compact)) return false;

  const rearranged = compact.slice(4) + compact.slice(0, 4);
  let remainder = 0;
  for (const char of rearranged) {
    const digits = /\d/.test(char) ? char : String(char.charCodeAt(0) - 55);
    for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

function detectIbans(text) {
  const matches = [];
  IBAN_CANDIDATE_REGEX.lastIndex = 0;

  for (const match of text.matchAll(IBAN_CANDIDATE_REGEX)) {
    const value = match[0];
    if (!isValidIban(value)) continue;
    matches.push({
      type: 'IBAN',
      value,
      normalized: value.replace(/[ -]/g, '').toUpperCase(),
      start: match.index,
      end: match.index + value.length,
    });
  }
  return matches;
}

module.exports = { detectIbans, isValidIban };
