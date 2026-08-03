'use strict';

const fs = require('fs');
const path = require('path');
const { detectAll } = require('../src/redact');
const { FIXTURES } = require('./fixtureConfig');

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

function metadataMatches(entities, testCase) {
  if (testCase.expected.length === 0) return true;
  if (testCase.country && entities.some((entity) => entity.country !== testCase.country)) return false;
  if (testCase.countries && !sameSet(entities.map((entity) => entity.country), testCase.countries)) return false;
  if (testCase.documentType && entities.some((entity) => entity.documentType !== testCase.documentType)) return false;
  return true;
}

function spansAreValid(text, entities) {
  return entities.every((entity, index) => (
    Number.isInteger(entity.start) &&
    Number.isInteger(entity.end) &&
    entity.start >= 0 &&
    entity.end > entity.start &&
    text.slice(entity.start, entity.end) === entity.value &&
    (index === 0 || entities[index - 1].end <= entity.start)
  ));
}

function expectedLocationsMatch(text, entities, expectedValues) {
  const remaining = [...entities];
  const searchOffsets = new Map();
  return expectedValues.every((value) => {
    const expectedStart = text.indexOf(value, searchOffsets.get(value) || 0);
    searchOffsets.set(value, expectedStart + value.length);
    const entityIndex = remaining.findIndex((entity) => (
      entity.value === value && entity.start === expectedStart && entity.end === expectedStart + value.length
    ));
    if (entityIndex === -1) return false;
    remaining.splice(entityIndex, 1);
    return true;
  });
}

let totalCases = 0;
let passedCases = 0;
const failures = [];

for (const { file, type } of FIXTURES) {
  const cases = loadFixture(file);
  console.log(`\n=== ${file} ===`);

  for (const testCase of cases) {
    totalCases++;
    const allEntities = detectAll(testCase.text, testCase.options || {});
    const found = allEntities.filter((e) => e.type === type).map((e) => e.value);
    const unexpectedTypes = allEntities.filter((e) => e.type !== type);
    const ok = sameSet(found, testCase.expected) &&
      metadataMatches(allEntities.filter((e) => e.type === type), testCase) &&
      spansAreValid(testCase.text, allEntities) &&
      expectedLocationsMatch(testCase.text, allEntities.filter((e) => e.type === type), testCase.expected) &&
      unexpectedTypes.length === 0;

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
