// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Session boundaries, late completions, retained waveforms and progress LEDs.
const assert = require('node:assert/strict');
const { createPage } = require('./ui_fixture');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
  const { api, dom, doc, win } = await createPage();
  try {
    function executionLines() {
      const cm = api.editorState.cm, lines = [];
      for (let decorations of cm.state.facet(win.CM6.EditorView.decorations)) {
        if (typeof decorations === 'function') decorations = decorations(cm);
        decorations.between(0, cm.state.doc.length, (from, _to, value) => {
          if (value.spec.attributes?.class === 'cm-execLine') lines.push(cm.state.doc.lineAt(from).number);
        });
      }
      return lines;
    }

    api.setRunPace('real');
    api.setClkDivBits(24);
    api.editor.value = '.text\nloop:\naddi x5, x5, 1\nj loop\n';
    api.assembleOnly();
    assert.deepEqual(executionLines(), [3]);
    api.toggleRunPause();
    assert.equal(api.run.running, true);
    assert.deepEqual(executionLines(), [], 'Run clears the editor marker immediately');
    await sleep(240);
    assert.ok(api.cpu.totalCycles > 0, 'execution continues with the marker hidden');
    assert.deepEqual(executionLines(), [], 'slow real-time batches leave the editor marker hidden');
    api.toggleRunPause();
    assert.deepEqual(executionLines(), [api.sourceLineForPc(api.cpu.pc)], 'Pause restores the current PC');
    api.stepOnce();
    assert.deepEqual(executionLines(), [api.sourceLineForPc(api.cpu.pc)], 'Step shows its new PC');
    api.stepBack();
    assert.deepEqual(executionLines(), [api.sourceLineForPc(api.cpu.pc)], 'Back restores the marker');
    api.setRunPace('max');
    api.run.breakpoints.add(4);
    api.toggleRunPause();
    assert.equal(api.run.running, false);
    assert.deepEqual(executionLines(), [4], 'a breakpoint restores the stopped instruction');
    api.run.breakpoints.clear();

    api.setSimEngineMode('hdl');
    api.closeSettingsModal();
    api.toggleWaveDock();

    const cm = api.editorState.cm, dispatch = cm.dispatch.bind(cm);
    const canvas = doc.getElementById('oledCanvas'), getContext = canvas.getContext.bind(canvas);
    let transactions = 0, paints = 0, red = -1;
    cm.dispatch = (...args) => { transactions++; return dispatch(...args); };
    canvas.getContext = (...args) => {
      const ctx = getContext(...args), put = ctx.putImageData.bind(ctx);
      ctx.putImageData = (image, ...args) => { paints++; red = image.data[0]; return put(image, ...args); };
      return ctx;
    };
    for (const simulator of ['icarus', 'verilator']) {
      api.resetAll();
      api.hdlConfig.simulator = simulator;
      api.oledResetPages();
      const base = api.layout.baseAddress, records = [];
      for (let i = 0; i < 52; i++) records.push(
        `@@I ${i} ${(base + (i % 2) * 4).toString(16)} 00000013\n@@W ${i} 5 ${i.toString(16)}\n@@L ${i} ${i.toString(16)}\n@@O ${i} 0 0 ${(i << 16).toString(16)}`);
      api.hdlRec.trace = api.hdlParseTrace(records.join('\n') + '\n@@F 52 33 00000000\n');
      api.hdlRec.trace.budget = 52;
      api.hdlRec.trace.regBank = 'dut.bank';
      api.hdlSeek(0);
      let finish;
      const running = api.hdlWithBusy(() => new Promise(resolve => { finish = resolve; }));
      while (!finish) await sleep(0);
      assert.deepEqual(executionLines(), [], simulator + ': busy Run hides the marker');
      transactions = paints = 0;
      for (let i = 1; i <= 50; i++) api.hdlSeek(i, true);
      assert.equal(transactions, 0, simulator + ': snapshots do not dispatch editor transactions');
      assert.equal(paints, 50, simulator + ': each snapshot paints the OLED once');
      assert.equal(api.cpu.regs[5], 49);
      assert.equal(doc.querySelector('#regBody tr:nth-child(6)').children[2].textContent, '00000031');
      assert.equal(api.getLedState(), 49);
      assert.equal(red, 49, simulator + ': the OLED displays the current snapshot');
      assert.equal(api.hdlCheckpoints.set, null, 'peripherals update without simulator checkpoints');
      finish();
      await running;
      assert.deepEqual(executionLines(), [api.sourceLineForPc(api.cpu.pc)], simulator + ': completion restores the marker');
    }
    cm.dispatch = dispatch;
    canvas.getContext = getContext;
    api.hdlConfig.simulator = 'icarus';
    const playbackTrace = api.hdlRec.trace;
    api.setRunPace('real');
    api.hdlRec.trace = playbackTrace;
    api.hdlSeek(0);
    api.hdlPlayTo(2);
    assert.deepEqual(executionLines(), [], 'standalone playback hides the marker');
    api.hdlStopPlay();
    assert.deepEqual(executionLines(), [api.sourceLineForPc(api.cpu.pc)], 'pausing playback restores the marker');
    api.setRunPace('max');
    api.resetAll();

    function recording() {
      const t = api.hdlParseTrace('@@I 50000 00400000 00000013\n@@I 50001 00400004 00000013\n@@F 50002 00 00000000\n');
      t.budget = 50002;
      api.hdlRec.trace = t;
      api.hdlRec.idx = 1;
      api.cpu.pc = 0x00400004;
      api.cpu.totalCycles = 50001;
      api.cpu.instructionCount = 1;
      api.hdlRec.pendingResim = true;
      api.hdlCheckpoints.set = { key: 'old', every: 1024, at: new Map([[1024, { txt: 'state', mem: [] }]]) };
      api.hdlCheckpoints.off = { key: 'old' };
      api.hdlCheckpoints.vlOff = 'old';
      api.hdlBuild.lastVcd = '$timescale 1ns $end\n$scope module cg3207_hdl_tb $end\n$var reg 1 ! CLK $end\n$upscope $end\n$enddefinitions $end\n#500005\n1!\n#500010\n0!\n#500015\n1!\n#500020\n0!\n#500025\n1!\n';
      api.updateWaveAvailability();
      return t;
    }
    function fresh(label) {
      assert.equal(api.hdlRec.trace, null, label + ': recording');
      assert.equal(api.hdlBuild.lastVcd, null, label + ': waveform');
      assert.equal(api.hdlCheckpoints.set, null, label + ': checkpoints');
      assert.equal(api.hdlCheckpoints.off, null, label + ': checkpoint failure state');
      assert.equal(api.hdlCheckpoints.vlOff, null, label + ': Verilator checkpoint failure state');
      assert.equal(api.hdlRec.pendingResim, false, label + ': pending input replay');
      assert.equal(api.cpu.totalCycles, 0, label + ': cycle');
      assert.equal(api.cpu.instructionCount, 0, label + ': instruction');
      assert.equal(api.getWaveState().start, 0, label + ': waveform position');
    }

    recording();
    api.waveFit();
    assert.equal(api.getWaveState().start, 50000, 'Fit starts at the retained waveform, not cycle zero');
    api.wavePan(-1);
    assert.equal(api.getWaveState().start, 50000, 'panning cannot leave an entirely blank earlier window');

    api.hdlRec.pendingResim = false;
    let releaseBusy;
    const busy = api.hdlWithBusy(() => new Promise(resolve => { releaseBusy = resolve; }));
    while (!releaseBusy) await sleep(0);
    const at = api.cpu.totalCycles;
    assert.equal(api.waveGotoCycle('0'), false);
    assert.equal(api.cpu.totalCycles, at, 'seeking cannot move an active simulation');
    assert.equal(doc.getElementById('waveCycleInput').disabled, true);
    api.updatePeripherals();
    const held = api.ui.clockLedLit;
    for (let i = 0; i < 4; i++) { await sleep(140); api.updatePeripherals(); }
    assert.equal(api.ui.clockLedLit, held, 'a busy operation with no cycle progress does not blink');
    api.resetAll();
    releaseBusy();
    await busy;
    fresh('Reset');

    const change = (id, value) => {
      const el = doc.getElementById(id);
      if (el.type === 'checkbox') el.checked = value; else el.value = value;
      el.dispatchEvent(new win.Event('change', { bubbles: true }));
    };
    for (const [label, act] of [
      ['cycle budget', () => api.setHdlCycles('16000')],
      ['waveform off', () => api.setHdlDumpVcd(false)],
      ['waveform on', () => api.setHdlDumpVcd(true)],
      ['waveform scope', () => api.setHdlWaveTop(true)],
      ['trace off', () => api.setHdlTrace(false)],
      ['trace on', () => api.setHdlTrace(true)],
      ['waveform timing', () => api.setHdlLiveWave('pause')],
      ['cross-check', () => api.setHdlCompare(true)],
      ['Verilog standard', () => change('hdlGeneration', '2005-sv')],
      ['register path', () => change('hdlRegPath', 'dut.RV1.custom.bank')],
      ['clock', () => api.setClkDivBits(16)],
      ['pacing', () => api.setRunPace('real')],
    ]) {
      recording();
      act();
      fresh(label);
    }
    assert.equal(api.hdlConfig.cycleBudget, 16000, 'settings themselves survive resets');
    assert.equal(api.clock.divBits, 16);

    recording();
    api.setSimEngineMode('js');
    fresh('switch to functional engine');
    api.setSimEngineMode('hdl');
    fresh('return to HDL engine');

    let finishOld, finishNew;
    const old = api.hdlWithBusy(() => new Promise(resolve => { finishOld = resolve; }));
    while (!finishOld) await sleep(0);
    api.resetAll();
    const next = api.hdlWithBusy(() => new Promise(resolve => { finishNew = resolve; }));
    while (!finishNew) await sleep(0);
    finishOld('old');
    assert.equal(await old, null, 'a discarded operation cannot return a current result');
    assert.equal(api.hdlActivity.running, true, 'its finally handler cannot unlock a newer operation');
    assert.equal(api.toolbar.reset.on, true, 'Reset stays available for the current operation');
    finishNew('new');
    assert.equal(await next, 'new');
    await sleep(10);
    assert.equal(api.hdlActivity.running, false);
    recording();
    win.dispatchEvent(new win.PageTransitionEvent('pageshow', { persisted: true }));
    fresh('restored browser page');
    console.log('PASS: paused editor markers, coherent snapshots with one OLED paint, fresh sessions, retained waveforms, progress LEDs and cancellation ownership');
  } finally { dom.window.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
