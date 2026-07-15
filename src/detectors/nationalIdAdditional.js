'use strict';

function compact(value) {
  return String(value).normalize('NFKC').toUpperCase().replace(/[\s.-]/g, '');
}

function validDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const CURP_ALPHABET = '0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';
const CURP_STATES = 'AS|BC|BS|CC|CL|CM|CS|CH|DF|DG|GT|GR|HG|JC|MC|MN|MS|NT|NL|OC|PL|QT|QR|SP|SL|SR|TC|TS|TL|VZ|YN|ZS|NE';
function isValidCurp(value) {
  const normalized = compact(value);
  const pattern = new RegExp(`^[A-ZÑ][AEIOUX][A-ZÑ]{2}\\d{6}[HMX](?:${CURP_STATES})[B-DF-HJ-NP-TV-ZÑX]{3}[0-9A-Z]\\d$`);
  if (!pattern.test(normalized)) return false;
  const yearPart = Number(normalized.slice(4, 6));
  const century = /\d/.test(normalized[16]) ? 1900 : 2000;
  if (!validDate(century + yearPart, Number(normalized.slice(6, 8)), Number(normalized.slice(8, 10)))) return false;
  let sum = 0;
  for (let index = 0; index < 17; index++) {
    const characterValue = CURP_ALPHABET.indexOf(normalized[index]);
    if (characterValue < 0) return false;
    sum += characterValue * (18 - index);
  }
  return (10 - (sum % 10)) % 10 === Number(normalized[17]);
}

function isValidArgentinaDni(value) {
  return /^\d{7,8}$/.test(compact(value));
}

function isValidNino(value) {
  return /^(?!BG|GB|KN|NK|NT|TN|ZZ)(?![DFIQUV][A-Z])(?![A-Z][DFIOQUV])[A-Z]{2}\d{6}[A-D]$/.test(compact(value));
}

function isValidGermanTaxId(value) {
  const normalized = compact(value);
  if (!/^[1-9]\d{10}$/.test(normalized)) return false;
  const counts = Array(10).fill(0);
  for (const digit of normalized.slice(0, 10)) counts[Number(digit)]++;
  const distribution = counts.sort((a, b) => a - b).join('');
  if (distribution !== '0111111112' && distribution !== '0011111113') return false;

  let product = 10;
  for (const digit of normalized.slice(0, 10)) {
    let sum = (Number(digit) + product) % 10;
    if (sum === 0) sum = 10;
    product = (2 * sum) % 11;
  }
  const check = 11 - product === 10 ? 0 : 11 - product;
  return check === Number(normalized[10]);
}

function isValidFrenchNir(value) {
  const normalized = compact(value);
  if (!/^[12]\d{4}(?:(?:\d{2}|2[AB])\d{6})\d{2}$/.test(normalized)) return false;
  const month = Number(normalized.slice(3, 5));
  if (month < 1 || month > 12) return false;
  const core = normalized.slice(0, -2).replace('2A', '19').replace('2B', '18');
  const expected = 97n - (BigInt(core) % 97n);
  return String(expected).padStart(2, '0') === normalized.slice(-2);
}

const ITALIAN_CF_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const ITALIAN_CF_ODD = [
  1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 1, 0, 5, 7, 9, 13, 15, 17,
  19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23,
];
function isValidCodiceFiscale(value) {
  const normalized = compact(value);
  if (!/^[A-Z]{6}[0-9LMNPQRSTUV]{2}[ABCDEHLMPRST][0-7LMNPQRST][0-9LMNPQRSTUV][A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/.test(normalized)) return false;
  let sum = 0;
  for (let index = 0; index < 15; index++) {
    const characterIndex = ITALIAN_CF_CHARS.indexOf(normalized[index]);
    sum += index % 2 === 0 ? ITALIAN_CF_ODD[characterIndex] : characterIndex;
  }
  return String.fromCharCode(65 + (sum % 26)) === normalized[15];
}

function isValidAustralianTfn(value) {
  const normalized = compact(value);
  if (!/^\d{9}$/.test(normalized) || /^(\d)\1{8}$/.test(normalized)) return false;
  const weights = [1, 4, 3, 7, 5, 8, 6, 9, 10];
  const sum = [...normalized].reduce((total, digit, index) => total + Number(digit) * weights[index], 0);
  return sum % 11 === 0;
}

function isValidJapaneseMyNumber(value) {
  const normalized = compact(value);
  if (!/^\d{12}$/.test(normalized) || /^(\d)\1{11}$/.test(normalized)) return false;
  const weights = [6, 5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const sum = [...normalized.slice(0, 11)].reduce((total, digit, index) => total + Number(digit) * weights[index], 0);
  const remainder = sum % 11;
  const check = remainder <= 1 ? 0 : 11 - remainder;
  return check === Number(normalized[11]);
}

function isValidSouthAfricanId(value) {
  const normalized = compact(value);
  if (!/^\d{10}[01][89]\d$/.test(normalized) || /^(\d)\1{12}$/.test(normalized)) return false;
  const yearPart = Number(normalized.slice(0, 2));
  const month = Number(normalized.slice(2, 4));
  const day = Number(normalized.slice(4, 6));
  if (!validDate(1900 + yearPart, month, day) && !validDate(2000 + yearPart, month, day)) return false;
  let sum = 0;
  for (let index = 0; index < normalized.length; index++) {
    let digit = Number(normalized[index]);
    if (index % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

const ADDITIONAL_DOCUMENTS = [
  {
    country: 'MX', documentType: 'CURP',
    regex: /\b(?:CURP|clave (?:ú|u)nica de registro de poblaci(?:ó|o)n)\s*(?:n(?:ú|u)mero|no\.?|#)?\s*[:=-]?\s*([A-ZÑ]{4}\d{6}[HMX][A-Z]{2}[A-ZÑX]{3}[0-9A-Z]\d)\b/giu,
    normalize: compact, validate: isValidCurp,
  },
  {
    country: 'AR', documentType: 'DNI',
    regex: /\b(?:DNI argentino|documento nacional de identidad argentino)\s*(?:n[°º.]?|n(?:ú|u)mero|#)?\s*[:=-]?\s*(\d{1,2}(?:[.\s]?\d{3}){2})\b/giu,
    normalize: compact, validate: isValidArgentinaDni,
  },
  {
    country: 'GB', documentType: 'NINO',
    regex: /\b(?:NINO|national insurance number)\s*(?:no\.?|number|#)?\s*[:=-]?\s*([A-Z]{2}\s*\d{2}\s*\d{2}\s*\d{2}\s*[A-D])\b/giu,
    normalize: compact, validate: isValidNino,
  },
  {
    country: 'DE', documentType: 'STEUER_ID',
    regex: /\b(?:Steuer-ID|Steueridentifikationsnummer|German tax ID)\s*(?:no\.?|nummer|number|#)?\s*[:=-]?\s*((?:\d[\s-]?){10}\d)\b/giu,
    normalize: compact, validate: isValidGermanTaxId,
  },
  {
    country: 'FR', documentType: 'NIR',
    regex: /\b(?:NIR|num(?:é|e)ro de s(?:é|e)curit(?:é|e) sociale|French social security number)\s*(?:no\.?|num(?:é|e)ro|number|#)?\s*[:=-]?\s*([12](?:[\s]?[0-9AB]){14})\b/giu,
    normalize: compact, validate: isValidFrenchNir,
  },
  {
    country: 'IT', documentType: 'CODICE_FISCALE',
    regex: /\b(?:codice fiscale|Italian tax code)\s*(?:no\.?|numero|number|#)?\s*[:=-]?\s*([A-Z0-9]{16})\b/giu,
    normalize: compact, validate: isValidCodiceFiscale,
  },
  {
    country: 'AU', documentType: 'TFN',
    regex: /\b(?:TFN|tax file number)\s*(?:no\.?|number|#)?\s*[:=-]?\s*(\d{3}[\s-]?\d{3}[\s-]?\d{3})\b/giu,
    normalize: compact, validate: isValidAustralianTfn,
  },
  {
    country: 'JP', documentType: 'MY_NUMBER',
    regex: /(?:マイナンバー|個人番号|My Number)\s*(?:no\.?|number|#)?\s*[:：=-]?\s*(\d{4}[\s-]?\d{4}[\s-]?\d{4})/giu,
    normalize: compact, validate: isValidJapaneseMyNumber,
  },
  {
    country: 'ZA', documentType: 'SA_ID',
    regex: /\b(?:South African ID|SA ID|identity number)\s*(?:no\.?|number|#)?\s*[:=-]?\s*(\d{13})\b/giu,
    normalize: compact, validate: isValidSouthAfricanId,
  },
];

module.exports = {
  ADDITIONAL_DOCUMENTS,
  isValidArgentinaDni,
  isValidAustralianTfn,
  isValidCodiceFiscale,
  isValidCurp,
  isValidFrenchNir,
  isValidGermanTaxId,
  isValidJapaneseMyNumber,
  isValidNino,
  isValidSouthAfricanId,
};
