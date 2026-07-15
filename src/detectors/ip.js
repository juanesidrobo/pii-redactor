'use strict';

const { isIP } = require('node:net');

const IPV4_CANDIDATE_REGEX = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?!\d|\.\d)/g;
const IPV6_CANDIDATE_REGEX = /(?<![\w:])[A-F\d:.]*:[A-F\d:.]+(?:%[\w.-]+)?(?![\w:])/gi;

function collectCandidates(text, regex) {
  regex.lastIndex = 0;
  return [...text.matchAll(regex)].map((match) => ({ value: match[0], start: match.index }));
}

function detectIps(text) {
  const candidates = [
    ...collectCandidates(text, IPV4_CANDIDATE_REGEX),
    ...collectCandidates(text, IPV6_CANDIDATE_REGEX),
  ];
  const matches = [];

  for (const candidate of candidates) {
    const value = candidate.value.replace(/\.$/, '');
    const version = isIP(value);
    if (!version) continue;
    matches.push({
      type: 'IP_ADDRESS',
      value,
      normalized: value.toLowerCase(),
      version,
      start: candidate.start,
      end: candidate.start + value.length,
    });
  }

  return matches
    .filter((candidate, index, all) => !all.some((other, otherIndex) => (
      otherIndex !== index &&
      other.start <= candidate.start &&
      other.end >= candidate.end &&
      other.end - other.start > candidate.end - candidate.start
    )))
    .sort((a, b) => a.start - b.start);
}

module.exports = { detectIps };
