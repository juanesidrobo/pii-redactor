'use strict';

const { performance } = require('node:perf_hooks');
const { detectAll } = require('../src/redact');

const CASES = [
  { bytes: 1_000, iterations: 100, maxP95Ms: 25 },
  { bytes: 10_000, iterations: 50, maxP95Ms: 50 },
  { bytes: 100_000, iterations: 20, maxP95Ms: 250 },
  { bytes: 1_000_000, iterations: 5, maxP95Ms: 2_000 },
];

function percentile(sorted, fraction) {
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];
}

function buildText(bytes) {
  const sample = 'Customer requested an update for the support ticket. No sensitive values here. ';
  return sample.repeat(Math.ceil(bytes / sample.length)).slice(0, bytes);
}

let failed = false;
console.log('Benchmark de detección - fase 1');
console.log('='.repeat(60));

for (const benchmarkCase of CASES) {
  const text = buildText(benchmarkCase.bytes);
  for (let index = 0; index < 3; index++) detectAll(text);

  const durations = [];
  for (let index = 0; index < benchmarkCase.iterations; index++) {
    const start = performance.now();
    detectAll(text);
    durations.push(performance.now() - start);
  }
  durations.sort((a, b) => a - b);
  const p50 = percentile(durations, 0.50);
  const p95 = percentile(durations, 0.95);
  const p99 = percentile(durations, 0.99);
  const passes = p95 <= benchmarkCase.maxP95Ms;
  if (!passes) failed = true;
  console.log(
    `${String(benchmarkCase.bytes).padStart(8)} bytes  ` +
    `p50=${p50.toFixed(2)}ms  p95=${p95.toFixed(2)}ms  p99=${p99.toFixed(2)}ms  ` +
    `limit=${benchmarkCase.maxP95Ms}ms  ${passes ? 'OK' : 'FAIL'}`,
  );
}

if (failed) process.exitCode = 1;
