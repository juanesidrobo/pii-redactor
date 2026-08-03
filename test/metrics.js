'use strict';

const fs = require('fs');
const path = require('path');
const { detectAll } = require('../src/redact');
const { FIXTURES } = require('./fixtureConfig');

const MIN_PRECISION = 0.99;
const MIN_RECALL = 0.95;

function loadFixture(file) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', file), 'utf8'));
}

function difference(left, right) {
  const remaining = [...right];
  return left.filter((value) => {
    const index = remaining.indexOf(value);
    if (index === -1) return true;
    remaining.splice(index, 1);
    return false;
  });
}

function pct(number) {
  return `${(number * 100).toFixed(0)}%`;
}

const cases = FIXTURES.flatMap(({ file, type }) => (
  loadFixture(file).map((testCase) => ({ ...testCase, expectedType: type }))
));

console.log('Reporte de precisión / recall - capa de patrones');
console.log('='.repeat(60));
let thresholdFailures = 0;
const entityTypes = [...new Set(FIXTURES.map(({ type }) => type))];

for (const type of entityTypes) {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  const categoryTally = {};
  const countryTally = {};

  for (const testCase of cases) {
    const foundEntities = detectAll(testCase.text, testCase.options || {}).filter((entity) => entity.type === type);
    const found = foundEntities.map((entity) => entity.value);
    const expected = testCase.expectedType === type ? testCase.expected : [];
    const falsePositives = difference(found, expected);
    const falseNegatives = difference(expected, found);
    const truePositives = found.length - falsePositives.length;

    tp += truePositives;
    fp += falsePositives.length;
    fn += falseNegatives.length;
    const tally = categoryTally[testCase.category] ||= { ok: 0, total: 0 };
    tally.total++;
    if (falsePositives.length === 0 && falseNegatives.length === 0) tally.ok++;
    const expectedCountries = testCase.countries || (testCase.country ? [testCase.country] : []);
    if (testCase.expectedType === type) {
      for (const expectedCountry of expectedCountries) {
        const country = countryTally[expectedCountry] ||= { ok: 0, total: 0 };
        country.total++;
        const metadataMatches = found.length === 0 || foundEntities.some((entity) => entity.country === expectedCountry);
        if (falsePositives.length === 0 && falseNegatives.length === 0 && metadataMatches) country.ok++;
      }
    }
  }

  const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  if (precision < MIN_PRECISION || recall < MIN_RECALL) thresholdFailures++;

  console.log(`\n${type}`);
  console.log(`  precision: ${pct(precision)}  (${tp} correctos, ${fp} falsos positivos)`);
  console.log(`  recall:    ${pct(recall)}  (${fn} casos reales no detectados)`);
  console.log(`  F1:        ${pct(f1)}`);
  console.log('  por categoría:');
  for (const [category, tally] of Object.entries(categoryTally)) {
    console.log(`    ${category.padEnd(22)} ${tally.ok}/${tally.total}`);
  }
  if (Object.keys(countryTally).length > 0) {
    console.log('  por país:');
    for (const [country, tally] of Object.entries(countryTally)) {
      console.log(`    ${country.padEnd(22)} ${tally.ok}/${tally.total}`);
    }
  }
}

console.log(`\n${'='.repeat(60)}`);
console.log(`Cada tipo se evalúa contra los ${cases.length} textos para detectar`);
console.log('falsos positivos cruzados entre todos los detectores.');
console.log(`Umbrales: precisión >= ${pct(MIN_PRECISION)}, recall >= ${pct(MIN_RECALL)}.`);
if (thresholdFailures > 0) process.exitCode = 1;
