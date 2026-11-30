// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Boundary cases with results derived from the destination format, not
// the implementation. No browser or external compiler is needed.
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');
const { buildSync } = require('../node_modules/esbuild');
const filename = path.resolve(__dirname, '../src/ts/machine/float.ts');
const built = buildSync({ entryPoints: [filename], bundle: true, platform: 'node', format: 'cjs', write: false });
const compiled = new Module(filename, module);
compiled._compile(built.outputFiles[0].text, filename);
const { fpBinary: binary, fpConvert: convert, fpSqrt: sqrt, fpFma: fma } = compiled.exports;
let checks = 0;
function modes(label, fn, expected) {
  expected.forEach((want, rm) => {
    assert.ok(Object.is(fn(rm), want), `${label}, rm=${rm}: got ${fn(rm)}, expected ${want}`);
    checks++;
  });
  assert.ok(Object.is(fn(7), expected[0]), label + ': dyn defaults to RNE');
  checks++;
}
for (const double of [false, true]) {
  const tag = double ? 'D' : 'S';
  const ulp = 2 ** (double ? -52 : -23);
  const min = double ? Number.MIN_VALUE : 2 ** -149;
  const max = double ? Number.MAX_VALUE : (2 - 2 ** -23) * 2 ** 127;
  modes(tag + ' positive halfway', rm => binary('add', 1, ulp / 2, double, rm), [1, 1, 1, 1 + ulp, 1 + ulp]);
  modes(tag + ' negative halfway', rm => binary('sub', -1, ulp / 2, double, rm), [-1, -1, -1 - ulp, -1, -1 - ulp]);
  modes(tag + ' odd halfway', rm => binary('add', 1 + ulp, ulp / 2, double, rm), [1 + 2 * ulp, 1 + ulp, 1 + ulp, 1 + 2 * ulp, 1 + 2 * ulp]);
  modes(tag + ' exact cancellation', rm => binary('add', 1, -1, double, rm), [0, 0, -0, 0, 0]);
  modes(tag + ' negative zero', rm => binary('add', -0, -0, double, rm), [-0, -0, -0, -0, -0]);
  modes(tag + ' multiply discarded bits', rm => binary('mul', 1 + ulp, 1 + ulp, double, rm), [1 + 2 * ulp, 1 + 2 * ulp, 1 + 2 * ulp, 1 + 3 * ulp, 1 + 2 * ulp]);
  modes(tag + ' positive underflow tie', rm => binary('div', min, 2, double, rm), [0, 0, 0, min, min]);
  modes(tag + ' negative underflow tie', rm => binary('div', -min, 2, double, rm), [-0, -0, -min, -0, -min]);
  modes(tag + ' positive overflow', rm => binary('mul', max, 2, double, rm), [Infinity, max, max, Infinity, Infinity]);
  modes(tag + ' negative overflow', rm => binary('mul', -max, 2, double, rm), [-Infinity, -max, -Infinity, -max, -Infinity]);
  const third = double ? 1 / 3 : Math.fround(1 / 3);
  const low = double ? third : third - 2 ** -25;
  const high = double ? third + 2 ** -54 : third;
  modes(tag + ' division', rm => binary('div', 1, 3, double, rm), [third, low, low, high, third]);
  const root = double ? Math.sqrt(2) : Math.fround(Math.sqrt(2));
  const rootLow = double ? root - 2 ** -52 : root;
  const rootHigh = double ? root : root + 2 ** -23;
  modes(tag + ' square root', rm => sqrt(2, double, rm), [root, rootLow, rootLow, rootHigh, root]);
  const delta = 2 ** (double ? -27 : -13);
  modes(tag + ' fused cancellation', rm => fma(1 + delta, 1 - delta, -1, double, rm), Array(5).fill(-delta * delta));
  modes(tag + ' FMA signed zero', rm => fma(1, 1, -1, double, rm), [0, 0, -0, 0, 0]);
  modes(tag + ' FMA subnormal', rm => fma(min, 0.5, min, double, rm), [2 * min, min, min, 2 * min, 2 * min]);
  modes(tag + ' FMA overflow before infinite addend', rm => fma(max, 2, -Infinity, double, rm), Array(5).fill(-Infinity));
  for (const rm of [0, 1, 2, 3, 4, 7]) {
    assert.ok(Number.isNaN(sqrt(-1, double, rm)));
    assert.ok(Object.is(sqrt(-0, double, rm), -0));
    assert.equal(binary('div', -1, 0, double, rm), -Infinity);
    assert.ok(Number.isNaN(fma(0, Infinity, 1, double, rm)));
    checks += 4;
  }
}
modes('integer to S', rm => convert(16777217, false, rm), [16777216, 16777216, 16777216, 16777218, 16777218]);
modes('D to S', rm => convert(1 + 2 ** -24, false, rm), [1, 1, 1, 1 + 2 ** -23, 1 + 2 ** -23]);
for (const rm of [5, 6]) {
  assert.throws(() => binary('add', 1, 2, false, rm), /Reserved/);
  checks++;
}
console.log(`PASS: ${checks} floating-point rounding checks`);
