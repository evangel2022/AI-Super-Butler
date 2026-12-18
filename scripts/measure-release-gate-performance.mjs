#!/usr/bin/env node
/** ASB-RELEASE-GATE-001 wrapper: run the real-clip perf measurement on the pose-only
 * build without overwriting historical P1.2–1.4 / product-readiness evidence. */
process.env.P1_PERF_OUT = 'docs/release-gate/PERFORMANCE_MEASUREMENTS.json';
await import('./measure-p1.2-1.4-performance.mjs');
// Annotate the output without touching measured values.
import fs from 'node:fs';
const file = process.env.P1_PERF_OUT;
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
data.task = 'ASB-RELEASE-GATE-001';
data.model = 'PoseLandmarker Lite only (EfficientDet-Lite0 removed for license clarity)';
data.localOnlyFixtures = 'Mixkit real/derived clips used locally only; excluded from public release.';
fs.writeFileSync(file, JSON.stringify(data, null, 2));
console.log('annotated', file);
