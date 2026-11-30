// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Real assembly and Step/Back, with distinct category costs so omissions are visible.
const assert = require('node:assert/strict');
const { createPage } = require('./ui_fixture');

(async () => {
  const { win, dom, doc, api } = await createPage();
  try {
    api.openSettingsModal('simulator');
    const architecture = doc.getElementById('simMicroarch');
    architecture.value = 'multi';
    architecture.dispatchEvent(new win.Event('change', { bubbles: true }));
    assert.equal(api.pipeline.arch, 'multi');
    for (const [category, cost] of Object.entries({ basic: 3, load: 17, store: 19, fp: 23 })) {
      const field = doc.getElementById('cf-' + category);
      field.value = String(cost);
      field.dispatchEvent(new win.Event('change', { bubbles: true }));
      assert.equal(api.run.cycleConfig[category], cost);
    }
    api.closeSettingsModal();
    const cases = [['addi x5, x0, 1', 3], ['lw x5, 0(x0)', 17], ['sw x5, 0(x2)', 19]];
    for (const format of ['s', 'd']) {
      cases.push([`${format === 's' ? 'flw' : 'fld'} f1, 0(x0)`, 17]);
      cases.push([`${format === 's' ? 'fsw' : 'fsd'} f1, 0(x2)`, 19]);
      cases.push([`fadd.${format} f1, f2, f3`, 23]);
      for (const op of ['fmadd', 'fmsub', 'fnmsub', 'fnmadd']) cases.push([`${op}.${format} f1, f2, f3, f4`, 23]);
    }
    for (const [instruction, cost] of cases) {
      api.editor.value = '.text\n' + instruction + '\n';
      api.assembleOnly();
      assert.equal(api.program.assembled, true, instruction);
      api.stepOnce();
      assert.equal(api.cpu.totalCycles, cost, instruction);
      assert.equal(api.cpu.instructionCount, 1, instruction);
      api.stepBack();
      assert.equal(api.cpu.totalCycles, 0, instruction + ' Back');
      api.stepOnce();
      assert.equal(api.cpu.totalCycles, cost, instruction + ' replay');
    }
    console.log(`PASS: ${cases.length} multi-cycle instruction costs through assembly, Step, Back and replay`);
  } finally { dom.window.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
