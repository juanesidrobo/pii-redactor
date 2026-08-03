'use strict';

const { detectCreditCards } = require('./detectors/creditCard');
const { detectEmails } = require('./detectors/email');
const { detectIbans } = require('./detectors/iban');
const { detectIps } = require('./detectors/ip');
const { detectNationalIds } = require('./detectors/nationalId');
const { detectPhones } = require('./detectors/phone');

const DEFAULT_MAX_TEXT_LENGTH = 1_000_000;
const RESTORABLE_PLACEHOLDER_PATTERN = /\{\{(?:EMAIL|PHONE|CREDIT_CARD|IP_ADDRESS|IBAN|NATIONAL_ID)_\d+\}\}/g;
const TYPE_PRIORITY = {
  CREDIT_CARD: 100,
  EMAIL: 100,
  IBAN: 100,
  IP_ADDRESS: 90,
  NATIONAL_ID: 110,
  PHONE: 70,
};

function assertText(text, maxTextLength = DEFAULT_MAX_TEXT_LENGTH) {
  if (typeof text !== 'string') throw new TypeError('text must be a string');
  if (text.length > maxTextLength) {
    throw new RangeError(`text exceeds the maximum length of ${maxTextLength} characters`);
  }
}

function overlaps(a, b) {
  return a.start < b.end && a.end > b.start;
}

function resolveOverlaps(candidates) {
  const selected = [];
  const ranked = [...candidates].sort((a, b) => {
    const priority = (TYPE_PRIORITY[b.type] || 0) - (TYPE_PRIORITY[a.type] || 0);
    if (priority !== 0) return priority;
    const length = (b.end - b.start) - (a.end - a.start);
    return length !== 0 ? length : a.start - b.start;
  });

  for (const candidate of ranked) {
    if (!selected.some((entity) => overlaps(candidate, entity))) selected.push(candidate);
  }
  return selected.sort((a, b) => a.start - b.start || a.end - b.end);
}

function detectAll(text, options = {}) {
  assertText(text, options.maxTextLength);
  const candidates = [
    ...detectCreditCards(text),
    ...detectEmails(text),
    ...detectIbans(text),
    ...detectIps(text),
    ...detectNationalIds(text),
    ...detectPhones(text, options),
  ];
  return resolveOverlaps(candidates);
}

function nextPlaceholder(type, counters, text, map) {
  let placeholder;
  do {
    counters[type] = (counters[type] || 0) + 1;
    placeholder = `{{${type}_${counters[type]}}}`;
  } while (text.includes(placeholder) || Object.hasOwn(map, placeholder));
  return placeholder;
}

function redact(text, options = {}) {
  const entities = detectAll(text, options);
  const counters = {};
  const map = Object.create(null);
  let maskedText = '';
  let cursor = 0;

  for (const entity of entities) {
    const placeholder = nextPlaceholder(entity.type, counters, text, map);
    map[placeholder] = entity.value;
    maskedText += text.slice(cursor, entity.start) + placeholder;
    cursor = entity.end;
  }
  maskedText += text.slice(cursor);

  const entitiesFound = {};
  for (const entity of entities) {
    entitiesFound[entity.type] = (entitiesFound[entity.type] || 0) + 1;
  }
  return { maskedText, entitiesFound, map, entities };
}

function restore(text, map, options = {}) {
  assertText(text, options.maxTextLength);
  if (!map || typeof map !== 'object' || Array.isArray(map)) {
    throw new TypeError('map must be an object');
  }

  return text.replace(RESTORABLE_PLACEHOLDER_PATTERN, (placeholder) => (
    Object.hasOwn(map, placeholder) ? map[placeholder] : placeholder
  ));
}

function validateRestoreText(text, map, options = {}) {
  assertText(text, options.maxTextLength);
  if (!map || typeof map !== 'object' || Array.isArray(map)) {
    throw new TypeError('map must be an object');
  }

  const counts = Object.create(null);
  for (const placeholder of text.match(RESTORABLE_PLACEHOLDER_PATTERN) || []) {
    if (!Object.hasOwn(map, placeholder)) continue;
    counts[placeholder] = (counts[placeholder] || 0) + 1;
    if (counts[placeholder] > 1) {
      const error = new RangeError('a restorable placeholder appears more than once');
      error.code = 'duplicate_placeholder';
      throw error;
    }
  }
}

module.exports = {
  DEFAULT_MAX_TEXT_LENGTH,
  detectAll,
  redact,
  resolveOverlaps,
  restore,
  validateRestoreText,
};
