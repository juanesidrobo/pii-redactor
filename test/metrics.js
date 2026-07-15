'use strict';

const fs = require('fs');
const path = require('path');
const { detectAll } = require('../src/redact');

const FIXTURES = [
  { file: 'emails.json', type: 'EMAIL' },
  { file: 'phones.json', type: 'PHONE' },
  { file: 'creditCards.json', type: 'CREDIT_CARD' },
];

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

for (const { type } of FIXTURES) {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  const categoryTally = {};

  for (const testCase of cases) {
    const found = detectAll(testCase.text)
      .filter((entity) => entity.type === type)
      .map((entity) => entity.value);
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
  }

  const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);

  console.log(`\n${type}`);
  console.log(`  precision: ${pct(precision)}  (${tp} correctos, ${fp} falsos positivos)`);
  console.log(`  recall:    ${pct(recall)}  (${fn} casos reales no detectados)`);
  console.log(`  F1:        ${pct(f1)}`);
  console.log('  por categoría:');
  for (const [category, tally] of Object.entries(categoryTally)) {
    console.log(`    ${category.padEnd(22)} ${tally.ok}/${tally.total}`);
  }
}

console.log(`\n${'='.repeat(60)}`);
console.log('Cada tipo se evalúa contra los 29 textos para detectar falsos');
console.log('positivos cruzados entre correos, teléfonos y tarjetas.');
