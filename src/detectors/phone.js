'use strict';

const { findPhoneNumbersInText, isSupportedCountry } = require('libphonenumber-js/max');

const DEFAULT_PHONE_COUNTRY = 'US';
const DOCUMENT_ACRONYM_CONTEXT_REGEX = /(?:SSN|SIN|NAS|DNI|NIE|NIF|PESEL|CPF|RUN|RUT|CURP|NINO|NIR|TFN|SA ID)\s*(?:no\.?|n(?:ú|u)mero|number|#)?\s*[:：#=-]?\s*$/u;
const DOCUMENT_NAME_CONTEXT_REGEX = /(?:social security number|national insurance number|Aadhaar|Aadhar|Steuer-ID|Steueridentifikationsnummer|German tax ID|s(?:é|e)curit(?:é|e) sociale|codice fiscale|Italian tax code|tax file number|My Number|マイナンバー|個人番号|South African ID|c(?:é|e)dula|documento de identidad)\s*(?:no\.?|n(?:ú|u)mero|number|#)?\s*[:：#=-]?\s*$/iu;
const NON_PHONE_NUMBER_CONTEXT_REGEX = /(?:pedido|order|orden|tracking|seguimiento|gu(?:í|i)a|factura|invoice|vuelo|flight|reserva|booking|folio|referencia|reference|c(?:ó|o)digo|code)\s*(?:n(?:ú|u)mero|number|no\.?|#)?\s*[:：#=-]?\s*$/iu;

function hasDocumentContext(text, start) {
  const context = text.slice(Math.max(0, start - 80), start);
  return DOCUMENT_ACRONYM_CONTEXT_REGEX.test(context) || DOCUMENT_NAME_CONTEXT_REGEX.test(context);
}

function hasNonPhoneNumberContext(text, start) {
  return NON_PHONE_NUMBER_CONTEXT_REGEX.test(text.slice(Math.max(0, start - 80), start));
}

function resolvePhoneCountry(options = {}) {
  const country = String(options.phoneCountry || DEFAULT_PHONE_COUNTRY).toUpperCase();
  if (!isSupportedCountry(country)) throw new RangeError(`unsupported phone country: ${country}`);
  return country;
}

function detectPhones(text, options = {}) {
  const phoneCountry = resolvePhoneCountry(options);

  return findPhoneNumbersInText(text, phoneCountry)
    .filter((match) => match.number.isValid())
    .filter((match) => !hasDocumentContext(text, match.startsAt))
    .filter((match) => !hasNonPhoneNumberContext(text, match.startsAt))
    .map((match) => ({
      type: 'PHONE',
      value: text.slice(match.startsAt, match.endsAt),
      normalized: match.number.getURI(),
      country: match.number.country || null,
      callingCode: match.number.countryCallingCode,
      extension: match.number.ext || null,
      start: match.startsAt,
      end: match.endsAt,
    }));
}

module.exports = { DEFAULT_PHONE_COUNTRY, detectPhones, resolvePhoneCountry };
