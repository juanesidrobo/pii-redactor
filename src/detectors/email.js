'use strict';

// Regex práctico (no cubre el 100% de la RFC 5322, nadie lo hace en producción).
// Cubre: local-part con puntos/guiones/+tags, subdominios, TLDs de varias letras.
const EMAIL_REGEX =
  /\b[A-Za-z0-9](?:[A-Za-z0-9._%+-]*[A-Za-z0-9])?@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+\b/g;

// Lista NO exhaustiva de TLDs comunes. Sin esto, "reporte@2024final.pdf"
// se detecta como correo porque ".pdf" tiene la forma de un dominio válido.
// Para producción real, considera usar la lista pública de IANA en vez de
// mantener esta a mano.
const COMMON_TLDS = new Set([
  'com', 'net', 'org', 'edu', 'gov', 'mil', 'int', 'co', 'io', 'ai', 'app',
  'dev', 'info', 'biz', 'me', 'tv', 'xyz', 'tech', 'online', 'store', 'blog',
  'cloud', 'name', 'pro', 'coop',
  'es', 'mx', 'ar', 'cl', 'pe', 'br', 'de', 'fr', 'it', 'nl', 'ca', 'us',
  'uk', 'in', 'cn', 'jp', 'kr', 'ru', 'uy', 'ec', 'bo', 'py', 've', 'pa',
  'cr', 'gt', 'hn', 'ni', 'sv', 'do', 'pr',
]);

function detectEmails(text) {
  const matches = [];
  let match;
  EMAIL_REGEX.lastIndex = 0;
  while ((match = EMAIL_REGEX.exec(text)) !== null) {
    const value = match[0];
    const lastLabel = value.split('.').pop().toLowerCase();
    if (!COMMON_TLDS.has(lastLabel)) continue;

    matches.push({
      type: 'EMAIL',
      value,
      normalized: value.toLowerCase(),
      start: match.index,
      end: match.index + value.length,
    });
  }
  return matches;
}

module.exports = { detectEmails };
