// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Input syscalls use the injected host with no browser globals.
const assert = require('node:assert/strict');
const vm = require('node:vm');
const path = require('node:path');
const { buildSync } = require('../node_modules/esbuild');

const built = buildSync({
  stdin: {
    contents: `export { handleECall } from './src/ts/machine/execute';
      export { cpu, layout } from './src/ts/machine/state';
      export { setMachineHost } from './src/ts/machine/host';
      export { getS, dregs } from './src/ts/machine/fpregs';
      export { getMemByte } from './src/ts/machine/memory';
      export { initializeState } from './src/ts/machine/reset';`,
    resolveDir: path.resolve(__dirname, '..'), loader: 'ts',
  },
  bundle: true, platform: 'node', format: 'cjs', write: false,
});
const context = { module: { exports: {} }, TextEncoder, TextDecoder };
vm.createContext(context);
vm.runInContext(built.outputFiles[0].text, context);
const { cpu, layout, handleECall, setMachineHost, getS, dregs, getMemByte, initializeState } = context.module.exports;
assert.equal(vm.runInContext('typeof prompt', context), 'undefined');
cpu.regs[17] = 5;
handleECall();
assert.equal(cpu.regs[10], 0, 'the default host treats unavailable input as cancelled');
let calls = 0;
function read(service, input, max = 4) {
  initializeState();
  setMachineHost({ readInput(message) { calls++; assert.match(message, new RegExp('Syscall ' + service + ' ')); return input; } });
  cpu.regs[17] = service;
  cpu.regs[10] = layout.dataBase;
  cpu.regs[11] = max;
  handleECall();
}
read(5, '-42'); assert.equal(cpu.regs[10], -42);
read(5, 'invalid'); assert.equal(cpu.regs[10], 0);
read(6, '1.5'); assert.equal(getS(10), 1.5);
read(7, '1.234567890123'); assert.equal(dregs[10], 1.234567890123);
read(8, 'abcdef');
assert.deepEqual(Array.from({ length: 4 }, (_, i) => getMemByte(layout.dataBase + i)), [97, 98, 99, 0]);
read(8, 'abc', 1); assert.equal(getMemByte(layout.dataBase), 0);
read(12, 'Zebra'); assert.equal(cpu.regs[10], 90);
for (const service of [5, 6, 7, 8, 12]) {
  read(service, null);
  const result = service === 6 ? getS(10) : service === 7 ? dregs[10]
    : service === 8 ? getMemByte(layout.dataBase) : cpu.regs[10];
  assert.equal(result, 0, `cancelled syscall ${service}`);
}
assert.equal(calls, 12, 'all input syscalls invoke the host exactly once');
console.log('PASS: headless input services, cancellation, string bounds and default host');
