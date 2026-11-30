// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Production boots without inspection globals; test pages expose one namespace.
const assert = require('node:assert/strict');
const { createPage } = require('./ui_fixture');

(async () => {
  for (const testApi of [false, true]) {
    const { dom, win, doc, api } = await createPage({ testApi });
    try {
      for (const name of ['cpu', 'program', 'editorState', 'assembleOnly', 'hdlSeek', 'setSimEngineMode', 'getRegs']) {
        assert.equal(win[name], undefined, name + ' must not be a global');
      }
      assert.equal(!!api, testApi, 'inspection is opt-in at build time');
      assert.equal(doc.getElementById('btnStep').disabled, false);
      doc.getElementById('btnStep').click();
      assert.equal(doc.getElementById('btnBack').disabled, false, 'production Step updates the toolbar');
      doc.getElementById('btnBack').click();
      assert.equal(doc.getElementById('btnBack').disabled, true, 'production Back restores the toolbar');
      if (api) {
        assert.equal(api.byId('unmounted-panel'), null);
        assert.throws(() => api.requiredById('unmounted-panel'), /#unmounted-panel is not mounted/);
        api.setPanelVisible('peripherals', true);
        const header = doc.querySelector('.periph-title');
        const section = header.closest('.periph-section');
        const folded = section.classList.contains('periph-folded');
        header.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        assert.equal(section.classList.contains('periph-folded'), !folded);
        header.dispatchEvent(new win.KeyboardEvent('keydown', { key: ' ', bubbles: true }));
        assert.equal(section.classList.contains('periph-folded'), folded);
        const dip = doc.getElementById('dip0');
        const checked = dip.getAttribute('aria-checked');
        dip.dispatchEvent(new win.KeyboardEvent('keydown', { key: ' ', bubbles: true }));
        assert.notEqual(dip.getAttribute('aria-checked'), checked, 'keyboard toggles a DIP switch');
        const original = api.editor.value;
        api.editor.value = original + '\n# edited\n';
        assert.equal(doc.getElementById('btnUndo').disabled, false);
        doc.getElementById('btnUndo').click();
        assert.equal(api.editor.value, original);
        assert.equal(doc.getElementById('btnRedo').disabled, false);
        doc.getElementById('btnRedo').click();
        assert.equal(api.editor.value, original + '\n# edited\n');
      }
    } finally { dom.window.close(); }
  }
  console.log('PASS: production/test API isolation, startup, toolbar actions, DOM lookup and CodeMirror undo/redo');
})().catch(e => { console.error(e); process.exitCode = 1; });
