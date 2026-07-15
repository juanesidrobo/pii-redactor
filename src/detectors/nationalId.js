'use strict';

const additional = require('./nationalIdAdditional');

function digits(value) {
  return value.replace(/\D/g, '');
}

function luhn(value) {
  let sum = 0;
  let doubleDigit = false;
  for (let index = value.length - 1; index >= 0; index--) {
    let digit = Number(value[index]);
    if (doubleDigit) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    doubleDigit = !doubleDigit;
  }
  return sum % 10 === 0;
}

function isValidUsSsn(value) {
  const compact = digits(value);
  if (!/^\d{9}$/.test(compact)) return false;
  const area = Number(compact.slice(0, 3));
  return area !== 0 && area !== 666 && area < 900 && compact.slice(3, 5) !== '00' && compact.slice(5) !== '0000';
}

function isValidCanadianSin(value) {
  const compact = digits(value);
  return /^[1-79]\d{8}$/.test(compact) && luhn(compact);
}

const SPAIN_LETTERS = 'TRWAGMYFPDXBNJZSQVHLCKE';
function isValidSpanishId(value) {
  const compact = value.replace(/[\s-]/g, '').toUpperCase();
  if (/^\d{8}[A-Z]$/.test(compact)) {
    return SPAIN_LETTERS[Number(compact.slice(0, 8)) % 23] === compact[8];
  }
  if (/^[XYZ]\d{7}[A-Z]$/.test(compact)) {
    const prefix = { X: '0', Y: '1', Z: '2' }[compact[0]];
    return SPAIN_LETTERS[Number(prefix + compact.slice(1, 8)) % 23] === compact[8];
  }
  return false;
}

function isValidCpf(value) {
  const compact = digits(value);
  if (!/^\d{11}$/.test(compact) || /^(\d)\1{10}$/.test(compact)) return false;
  const checkDigit = (length) => {
    let sum = 0;
    for (let index = 0; index < length; index++) sum += Number(compact[index]) * (length + 1 - index);
    const result = 11 - (sum % 11);
    return result >= 10 ? 0 : result;
  };
  return checkDigit(9) === Number(compact[9]) && checkDigit(10) === Number(compact[10]);
}

function isValidChileanRun(value) {
  const compact = value.replace(/[.\s-]/g, '').toUpperCase();
  if (!/^\d{7,8}[0-9K]$/.test(compact)) return false;
  const body = compact.slice(0, -1);
  let sum = 0;
  let weight = 2;
  for (let index = body.length - 1; index >= 0; index--) {
    sum += Number(body[index]) * weight;
    weight = weight === 7 ? 2 : weight + 1;
  }
  const result = 11 - (sum % 11);
  const expected = result === 11 ? '0' : result === 10 ? 'K' : String(result);
  return compact.at(-1) === expected;
}

function parsePeselDate(compact) {
  const yearPart = Number(compact.slice(0, 2));
  const encodedMonth = Number(compact.slice(2, 4));
  const day = Number(compact.slice(4, 6));
  let century;
  let month;
  if (encodedMonth >= 1 && encodedMonth <= 12) [century, month] = [1900, encodedMonth];
  else if (encodedMonth >= 21 && encodedMonth <= 32) [century, month] = [2000, encodedMonth - 20];
  else if (encodedMonth >= 41 && encodedMonth <= 52) [century, month] = [2100, encodedMonth - 40];
  else if (encodedMonth >= 61 && encodedMonth <= 72) [century, month] = [2200, encodedMonth - 60];
  else if (encodedMonth >= 81 && encodedMonth <= 92) [century, month] = [1800, encodedMonth - 80];
  else return false;
  const date = new Date(Date.UTC(century + yearPart, month - 1, day));
  return date.getUTCFullYear() === century + yearPart && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function isValidPesel(value) {
  const compact = digits(value);
  if (!/^\d{11}$/.test(compact) || !parsePeselDate(compact)) return false;
  const weights = [1, 3, 7, 9, 1, 3, 7, 9, 1, 3];
  const sum = weights.reduce((total, weight, index) => total + Number(compact[index]) * weight, 0);
  return (10 - (sum % 10)) % 10 === Number(compact[10]);
}

const VERHOEFF_D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6], [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4], [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const VERHOEFF_P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2], [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];
function isValidAadhaar(value) {
  const compact = digits(value);
  if (!/^[2-9]\d{11}$/.test(compact) || /^(\d)\1{11}$/.test(compact)) return false;
  let checksum = 0;
  [...compact].reverse().forEach((digit, index) => {
    checksum = VERHOEFF_D[checksum][VERHOEFF_P[index % 8][Number(digit)]];
  });
  return checksum === 0;
}

function isRealDate(value) {
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(4, 6));
  const day = Number(value.slice(6, 8));
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day && date <= new Date();
}

function isValidChineseResidentId(value) {
  const compact = value.toUpperCase();
  if (!/^\d{17}[0-9X]$/.test(compact) || !isRealDate(compact.slice(6, 14))) return false;
  const province = Number(compact.slice(0, 2));
  if (![11, 12, 13, 14, 15, 21, 22, 23, 31, 32, 33, 34, 35, 36, 37, 41, 42, 43, 44, 45, 46, 50, 51, 52, 53, 54, 61, 62, 63, 64, 65].includes(province)) return false;
  const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const checks = ['1', '0', 'X', '9', '8', '7', '6', '5', '4', '3', '2'];
  const sum = weights.reduce((total, weight, index) => total + Number(compact[index]) * weight, 0);
  return compact[17] === checks[sum % 11];
}

const DOCUMENTS = [
  {
    country: 'CO', documentType: 'CC',
    regex: /\b(?:c(?:é|e)dula(?:\s+de\s+ciudadan(?:í|i)a)?|c\.?\s*c\.?|documento\s+de\s+identidad)\s*(?:n(?:ú|u)mero|n[.º°o])?\s*[:#-]?\s*(\d(?:[ .]?\d){5,9})\b/giu,
    normalize: digits, validate: (value) => /^\d{6,10}$/.test(digits(value)),
  },
  {
    country: 'US', documentType: 'SSN',
    regex: /\b(?:SSN|social security number)\s*(?:no\.?|number|#)?\s*[:=-]?\s*(\d{3}[ -]?\d{2}[ -]?\d{4})\b/giu,
    normalize: digits, validate: isValidUsSsn,
  },
  {
    country: 'CA', documentType: 'SIN',
    regex: /\b(?:SIN|NAS|social insurance number|num(?:é|e)ro d['’]assurance sociale)\s*(?:no\.?|number|num(?:é|e)ro|#)?\s*[:=-]?\s*([1-79]\d{2}(?:[ -]?\d{3}){2})\b/giu,
    normalize: digits, validate: isValidCanadianSin,
    validateMatch: (match) => /^(?:SIN|NAS)\b/.test(match[0]) || /^(?:social insurance number|num(?:é|e)ro d['’]assurance sociale)\b/i.test(match[0]),
  },
  {
    country: 'ES', documentType: 'DNI_NIE',
    regex: /\b(?:DNI(?:e)?|NIF|NIE|documento nacional de identidad|n(?:ú|u)mero de identidad de extranjero)\s*(?:no\.?|n(?:ú|u)m(?:ero)?\.?|#)?\s*[:=-]?\s*(\d{8}[ -]?[A-HJ-NP-TV-Z]|[XYZ][ -]?\d{7}[ -]?[A-HJ-NP-TV-Z])\b/giu,
    normalize: (value) => value.replace(/[\s-]/g, '').toUpperCase(), validate: isValidSpanishId,
  },
  {
    country: 'PL', documentType: 'PESEL',
    regex: /\b(?:PESEL|numer\s+PESEL|Polish\s+(?:national\s+)?identification\s+number)\s*(?:no\.?|number|#)?\s*[:=-]?\s*(\d{11})\b/giu,
    normalize: digits, validate: isValidPesel,
  },
  {
    country: 'BR', documentType: 'CPF',
    regex: /\b(?:CPF|cadastro de pessoas f(?:í|i)sicas|carteira de identidade nacional|CIN)\s*(?:no\.?|n(?:ú|u)mero|#)?\s*[:=-]?\s*(\d{3}\.\d{3}\.\d{3}-\d{2}|\d{11})\b/giu,
    normalize: digits, validate: isValidCpf,
  },
  {
    country: 'CL', documentType: 'RUN',
    regex: /\b(?:RUN|rol (?:ú|u)nico nacional|RUT\s+(?:personal|persona natural)|c(?:é|e)dula chilena)\s*(?:no\.?|n(?:ú|u)mero|#)?\s*[:=-]?\s*(\d{1,2}(?:\.\d{3}){2}-[0-9K]|\d{7,8}-?[0-9K])\b/giu,
    normalize: (value) => value.replace(/[.\s-]/g, '').toUpperCase(), validate: isValidChileanRun,
    validateMatch: (match) => /^(?:RUN|RUT)\b/.test(match[0]) || /^(?:rol (?:ú|u)nico nacional|c(?:é|e)dula chilena)\b/i.test(match[0]),
  },
  {
    country: 'IN', documentType: 'AADHAAR',
    regex: /\b(?:Aadhaar|Aadhar|UIDAI\s+UID)\s*(?:number|no\.?|#)?\s*[:=-]?\s*([2-9]\d{3}(?:[ -]?\d{4}){2})\b/giu,
    normalize: digits, validate: isValidAadhaar,
  },
  {
    country: 'CN', documentType: 'PRC_RESIDENT_ID',
    regex: /(?:居民身份证(?:号码)?|公民身份号码|身份证号?|Chinese\s+(?:resident|national)\s+ID(?:\s+number)?)\s*[:：#=-]?\s*(\d{17}[0-9X])(?=$|[^\p{L}\p{N}])/giu,
    normalize: (value) => value.toUpperCase(), validate: isValidChineseResidentId,
  },
  ...additional.ADDITIONAL_DOCUMENTS,
];

function detectNationalIds(text) {
  const matches = [];
  for (const document of DOCUMENTS) {
    document.regex.lastIndex = 0;
    for (const match of text.matchAll(document.regex)) {
      const value = match[1];
      if (document.validateMatch && !document.validateMatch(match)) continue;
      if (!document.validate(value)) continue;
      const start = match.index + match[0].lastIndexOf(value);
      matches.push({
        type: 'NATIONAL_ID',
        value,
        normalized: document.normalize(value),
        country: document.country,
        documentType: document.documentType,
        start,
        end: start + value.length,
      });
    }
  }
  return matches.sort((a, b) => a.start - b.start);
}

module.exports = {
  detectNationalIds,
  isValidAadhaar,
  isValidCanadianSin,
  isValidChineseResidentId,
  isValidChileanRun,
  isValidCpf,
  isValidPesel,
  isValidSpanishId,
  isValidUsSsn,
  ...additional,
};
