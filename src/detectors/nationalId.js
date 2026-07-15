'use strict';

// Colombian IDs have no public checksum. Context is required to avoid
// treating every order or tracking number as an identity document.
const CO_ID_REGEX = /\b(?:c(?:é|e)dula(?:\s+de\s+ciudadan(?:í|i)a)?|c\.?\s*c\.?|documento(?:\s+de\s+identidad)?)\s*(?:n(?:ú|u)mero|n[.º°o])?\s*[:#-]?\s*(\d(?:[ .]?\d){5,9})\b/gi;

function detectNationalIds(text) {
  const matches = [];
  CO_ID_REGEX.lastIndex = 0;

  for (const match of text.matchAll(CO_ID_REGEX)) {
    const value = match[1];
    const start = match.index + match[0].lastIndexOf(value);
    matches.push({
      type: 'NATIONAL_ID',
      value,
      normalized: value.replace(/\D/g, ''),
      country: 'CO',
      start,
      end: start + value.length,
    });
  }
  return matches;
}

module.exports = { detectNationalIds };
