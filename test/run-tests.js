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
  const filePath = path.join(__dirname, 'fixtures', file);
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function sameSet(a, b) {
  const aSorted = [...a].sort();
  const bSorted = [...b].sort();
  return (
    aSorted.length === bSorted.length &&
    aSorted.every((v, i) => v === bSorted[i])
  );
}

let totalCases = 0;
let passedCases = 0;
const failures = [];

for (const { file, type } of FIXTURES) {
  const cases = loadFixture(file);
  console.log(`\n=== ${file} ===`);

  for (const testCase of cases) {
    totalCases++;
    const allEntities = detectAll(testCase.text);
    const found = allEntities.filter((e) => e.type === type).map((e) => e.value);
    const unexpectedTypes = allEntities.filter((e) => e.type !== type);
    const ok = sameSet(found, testCase.expected) && unexpectedTypes.length === 0;

    if (ok) {
      passedCases++;
      console.log(`  [OK]   ${testCase.id} (${testCase.category})`);
    } else {
      failures.push({ ...testCase, found, unexpectedTypes });
      console.log(`  [FAIL] ${testCase.id} (${testCase.category})`);
      console.log(`         texto:    "${testCase.text}"`);
      console.log(`         esperado: ${JSON.stringify(testCase.expected)}`);
      console.log(`         obtenido: ${JSON.stringify(found)}`);
      if (unexpectedTypes.length > 0) {
        console.log(`         otros tipos: ${JSON.stringify(unexpectedTypes.map((e) => e.type))}`);
      }
    }
  }
}

console.log(`\n${'='.repeat(50)}`);
console.log(`Resultado: ${passedCases}/${totalCases} casos pasaron`);

if (failures.length > 0) {
  console.log(`\n${failures.length} fallo(s) — casi todos son "false_positive_trap"`);
  console.log('esperados. Corre "npm run metrics" para ver precisión/recall');
  console.log('por tipo y entender si el fallo es un problema real o un límite');
  console.log('conocido del regex (ver README.md).');
}

process.exit(failures.length > 0 ? 1 : 0);
