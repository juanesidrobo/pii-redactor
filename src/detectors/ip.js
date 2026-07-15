'use strict';

const { isIP } = require('node:net');

const IP_CANDIDATE_REGEX = /(?<![\w:])(?:[a-fA-F\d]{0,4}:){2,7}[a-fA-F\d]{0,4}(?![\w:])|(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g;

function detectIps(text) {
  const matches = [];
  IP_CANDIDATE_REGEX.lastIndex = 0;

  for (const match of text.matchAll(IP_CANDIDATE_REGEX)) {
    const value = match[0];
    const version = isIP(value);
    if (!version) continue;
    matches.push({
      type: 'IP_ADDRESS',
      value,
      normalized: value.toLowerCase(),
      version,
      start: match.index,
      end: match.index + value.length,
    });
  }
  return matches;
}

module.exports = { detectIps };
