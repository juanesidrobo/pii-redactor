'use strict';

const { findPhoneNumbersInText } = require('libphonenumber-js/max');

function detectPhones(text, options = {}) {
  const defaultCountry = options.defaultCountry || 'CO';

  return findPhoneNumbersInText(text, defaultCountry)
    .filter((match) => match.number.isValid())
    .map((match) => ({
      type: 'PHONE',
      value: text.slice(match.startsAt, match.endsAt),
      normalized: match.number.number,
      start: match.startsAt,
      end: match.endsAt,
    }));
}

module.exports = { detectPhones };
