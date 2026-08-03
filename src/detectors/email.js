'use strict';

const { domainToASCII } = require('node:url');
const { parse } = require('tldts');

const EMAIL_CANDIDATE_REGEX = /(?<![\p{L}\p{M}\p{N}!#$%&'*+/=?^_`{|}~.-])([A-Z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Z0-9!#$%&'*+/=?^_`{|}~-]+)*)@([\p{L}\p{M}\p{N}\u00B7\u0375\u05F3\u05F4\u30FB\u200C\u200D-]+(?:[.\u3002\uFF0E\uFF61][\p{L}\p{M}\p{N}\u00B7\u0375\u05F3\u05F4\u30FB\u200C\u200D-]+)+)(?![\p{L}\p{M}\p{N}_-]|[.\u3002\uFF0E\uFF61](?=[\p{L}\p{M}\p{N}_.\u3002\uFF0E\uFF61-]))/giu;

function validateEmailParts(localPart, unicodeDomain) {
  if (localPart.length > 64) return null;
  const asciiDomain = domainToASCII(unicodeDomain).toLowerCase();
  if (!asciiDomain || asciiDomain.length > 253) return null;

  const labels = asciiDomain.split('.');
  if (labels.length < 2 || labels.some((label) => (
    label.length === 0 ||
    label.length > 63 ||
    !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label)
  ))) return null;

  const domainInfo = parse(asciiDomain, {
    extractHostname: false,
    allowIcannDomains: true,
    allowPrivateDomains: false,
  });
  if (domainInfo.isIcann !== true || domainInfo.isIp || domainInfo.domain === null) return null;

  const normalized = `${localPart}@${asciiDomain}`;
  if (normalized.length > 254) return null;
  return { asciiDomain, normalized };
}

function detectEmails(text) {
  const matches = [];
  EMAIL_CANDIDATE_REGEX.lastIndex = 0;

  for (const match of text.matchAll(EMAIL_CANDIDATE_REGEX)) {
    const value = match[0];
    const validated = validateEmailParts(match[1], match[2]);
    if (!validated) continue;
    matches.push({
      type: 'EMAIL',
      value,
      normalized: validated.normalized,
      asciiDomain: validated.asciiDomain,
      start: match.index,
      end: match.index + value.length,
    });
  }
  return matches;
}

module.exports = { detectEmails, validateEmailParts };
