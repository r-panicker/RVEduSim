// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

/*
 * The desktop app's native Icarus, through the page's own HDL flow.
 *
 * Two copies of the page run side by side in jsdom, each given a
 * window.rvNative bridge like the one the desktop app provides. One bridge
 * runs the native build through rvnative-bridge (desktop/native, the engine
 * the app uses); the other runs the vendored WASM build in Node, the way the
 * page's worker does. Both pages then do the same things - load the RV/ folder,
 * run, change a switch mid-recording - and their recordings and waveforms
 * must be identical. The folder picker's selection and re-reading are
 * checked on the native page, and so are runs recorded in chunks, which
 * take input while they run.
 *
 * Needs Rust (cargo builds the bridge) and a native Icarus build:
 * bash desktop/scripts/build-iverilog.sh desktop/iverilog/<os>-<arch>
 * (or HDL_NATIVE_DIR pointing at one).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');
const { installExamplesFetch } = require('./examples_fetch');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
// The RTL core, or the prebuilt one in examples/hdl (see core_dir.js).
const { dir: RV, prebuilt: PREBUILT } = require('./core_dir').coreOrPrebuilt();
const ENGINE = process.env.HDL_ENGINE_DIR || path.join(ROOT, 'vendor', 'verisim');
const { createRunner, createVerilator, findBinDir, findVerilator, readFolder, icarusDirs, verilatorDirs } = require('./native_bridge');
const OS = { darwin: 'mac', win32: 'win' }[process.platform] || process.platform;
const NATIVE = findBinDir(icarusDirs());

const html = require('./page').html();
const CM6 = fs.readFileSync(path.join(__dirname, 'cm6_bundle.min.js'), 'utf8');
const DESIGN = PREBUILT ? fs.readdirSync(RV).filter(f => /\.v$/.test(f))
  : ['ALU.v', 'Decoder.v', 'Extend.v', 'MCycle.v', 'PC_Logic.v', 'ProgramCounter.v',
     'RegFile.v', 'Shifter.v', 'RV.v', 'Wrapper.v'];
// The file the folder tests edit and break, and a module it declares.
const EDIT = PREBUILT ? 'RV_reference.v' : 'ALU.v';
const EDIT_MODULE = PREBUILT ? 'RV' : 'ALU';
const EDIT_RE = EDIT.replace(/\./g, '\\.');
const BACKUP = EDIT.replace(/\.v$/, '_backup.v');

let passed = 0, failed = 0;
function check(label, cond) {
  if (cond) { passed++; console.log('  ✅ ' + label); }
  else { failed++; console.log('  ❌ ' + label); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// The WASM build, run in Node the way the page's worker runs it.
function wasmRunner() {
  const factories = {};
  return {
    async run(id, tool, files, args, opts) {
      const factory = factories[tool] ||
        (factories[tool] = (await import('file://' + path.join(ENGINE, tool + '.js'))).default);
      const out = [], err = [];
      const m = await factory({ print: s => out.push(s), printErr: s => (opts.merge ? out : err).push(s) });
      for (const name in files) m.FS.writeFile('/' + name, files[name]);
      try { m.callMain(args); } catch (e) { if (!(e && e.name === 'ExitStatus')) throw e; }
      const got = {};
      if (opts.keep) {
        const re = new RegExp(opts.keep);
        for (const name of m.FS.readdir('/')) if (re.test(name)) got[name] = m.FS.readFile('/' + name);
      }
      return { out, err, files: got };
    },
    kill() {}
  };
}

// A page with the bridge preload.js would give it, running its stages on the
// given runner and reading folders from disk; folder.next is what the folder
// dialog returns.
function makePage(runner, folder) {
  const timing = { ms: {} };
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', resources: 'usable',
    url: 'http://localhost:8080/index.html',
    beforeParse(window) {
      window.__RVSIM_EXTERNAL_CM6 = true;
      window.addEventListener('DOMContentLoaded', () => {
        try { window.eval(CM6); } catch (e) { console.error('CM6 inject failed:', e.message); }
      });
      window.requestAnimationFrame = cb => setTimeout(cb, 16);
      window.cancelAnimationFrame = id => clearTimeout(id);
      window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
      window.Range.prototype.getClientRects = () => [];
      window.Range.prototype.getBoundingClientRect = () => ({ top:0,bottom:0,left:0,right:0,width:0,height:0 });
      window.Element.prototype.getClientRects = () => [];
      window.Element.prototype.getBoundingClientRect = () => ({ top:0,bottom:0,left:0,right:0,width:0,height:0 });
      if (window.HTMLCanvasElement) {
        window.HTMLCanvasElement.prototype.getContext = () => ({
          createImageData: (w,h) => ({ data: new Uint8Array(w*h*4), width:w, height:h }),
          putImageData(){}, fillRect(){}, clearRect(){}, drawImage(){}, fillText(){}, strokeRect(){},
          beginPath(){}, moveTo(){}, lineTo(){}, stroke(){}, save(){}, restore(){}, rect(){}, clip(){},
          setTransform(){}, closePath(){}, fill(){}, translate(){}, scale(){}, arc(){}, setLineDash(){}, strokeText(){},
          getImageData: () => ({ data: new Uint8Array(4) }), measureText: () => ({ width: 0 })
        });
      }
      installExamplesFetch(window);
      window.TextDecoder = TextDecoder;
      window.TextEncoder = TextEncoder;
      window.rvNative = {
        icarus: true, icarusVersion: 'test', platform: process.platform, rememberedFolder: null,
        async hdlRun(id, tool, files, args, opts) {
          const t0 = Date.now();
          try { return await runner.run(id, tool, files, args, opts); }
          finally { timing.ms[tool] = (timing.ms[tool] || 0) + Date.now() - t0; }
        },
        hdlKill: id => runner.kill(id),
        pickFolder: async () => folder.next,
        readFolder: dir => readFolder(dir),
        forgetFolder: async () => {}
      };
    }
  });
  return { win: dom.window, doc: dom.window.document, timing };
}

const consoleText = doc => [...doc.querySelectorAll('#console div')].map(d => d.textContent);
const stripVcdDate = v => (v || '').replace(/\$date[\s\S]*?\$end/, '');
async function until(cond, ms) {
  const t0 = Date.now();
  while (!cond()) { if (Date.now() - t0 > (ms || 60000)) return false; await sleep(20); }
  return true;
}

setTimeout(async () => {
  try {
    console.log('===========================================================');
    console.log('🖥  NATIVE ICARUS (the desktop app) AGAINST ICARUS/WASM');
    console.log('===========================================================');
    if (!NATIVE) {
      check('A native Icarus build is present (desktop/scripts/build-iverilog.sh, or set HDL_NATIVE_DIR)', false);
      throw new Error('no native build');
    }
    console.log('  native build: ' + NATIVE + ' (' + fs.readFileSync(path.join(NATIVE, 'VERSION'), 'utf8').trim() + ')');

    // A student's folder: the design, the course testbenches beside it, a
    // Vivado run folder holding a generated copy, and VHDL files.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rvsim-folder-'));
    for (const f of fs.readdirSync(RV)) if (/\.(v|vhd)$/.test(f)) fs.copyFileSync(path.join(RV, f), path.join(dir, f));
    // The prebuilt core comes without testbenches; one stands in for them.
    if (PREBUILT) fs.writeFileSync(path.join(dir, 'test_Wrapper_DIP_to_LED.v'), 'module test_Wrapper_DIP_to_LED;\n  Wrapper dut();\nendmodule\n');
    const testbenches = fs.readdirSync(dir).filter(f => /^test_.*\.v$/.test(f)).length;
    fs.mkdirSync(path.join(dir, 'proj.runs', 'synth_1'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'proj.runs', 'synth_1', 'RV_stub.v'), 'module RV(input CLK); endmodule\n');
    const folder = { next: dir };

    const nat = makePage(createRunner(NATIVE), folder);
    const wasm = makePage(wasmRunner(), folder);
    await sleep(1500);

    // --- 1. Picking the folder --------------------------------------
    console.log('\n[1] A folder loads what sits under Wrapper');
    for (const p of [nat, wasm]) await p.win.rvsimTest.hdlPickFolder();
    const names = nat.win.rvsimTest.getHdlFiles().map(f => f.name).sort();
    check('The ' + DESIGN.length + ' design files are loaded (' + names.join(', ') + ')',
      names.join() === DESIGN.slice().sort().join());
    check('The testbenches beside them are left out, and the console names them',
      consoleText(nat.doc).some(l => new RegExp('Left out ' + testbenches + ' file').test(l) && /test_Wrapper_DIP_to_LED\.v/.test(l)));
    check('The copy under proj.runs/ is not loaded',
      !nat.win.rvsimTest.getHdlFiles().some(f => /RV_stub/.test(f.folderPath || '')));
    check('The sources note names the folder',
      new RegExp(DESIGN.length + ' loaded from ' + path.basename(dir) + ', Wrapper found')
        .test(nat.doc.getElementById('hdlSourcesNote').textContent));
    check('Picking a folder switches to HDL mode', nat.win.rvsimTest.getSimEngineMode() === 'hdl');
    check('The folder button is offered', nat.doc.getElementById('hdlFolderBtn').style.display !== 'none');
    // The same reader, for an examples folder: programs and the index, no Verilog.
    const exFiles = (await readFolder(path.join(ROOT, 'examples'), 'examples')).map(f => f.path);
    check('An examples folder is read for its programs and index.txt (' + exFiles.length + ' files)',
      exFiles.includes('index.txt') && exFiles.includes('asm/fibonacci.asm') && exFiles.includes('c/fibonacci.c') &&
      !exFiles.some(f => /\.v$/.test(f)));

    // --- 2. The same run, both engines --------------------------------
    console.log('\n[2] A run records the same thing on both engines');
    for (const p of [nat, wasm]) {
      await p.win.rvsimTest.loadExample('dip_led');
      p.win.rvsimTest.setDipSwitches(0x00ad);
    }
    const t0 = Date.now();
    const tn = await nat.win.rvsimTest.hdlStartTrace(40000);
    const tNat = Date.now() - t0;
    const t1 = Date.now();
    const tw = await wasm.win.rvsimTest.hdlStartTrace(40000);
    const tWasm = Date.now() - t1;
    console.log('    40,000 cycles from cold: native ' + tNat + ' ms ' + JSON.stringify(nat.timing.ms) +
      ', WASM ' + tWasm + ' ms ' + JSON.stringify(wasm.timing.ms));
    check('The native run produced a recording', !!tn && tn.steps.length > 1000);
    check('Both engines record the same ' + (tn ? tn.steps.length : 0) + ' instructions',
      !!tn && !!tw && JSON.stringify(tn.steps) === JSON.stringify(tw.steps));
    check('…and the same waveform',
      !!nat.win.rvsimTest.getHdlLastVcd() && stripVcdDate(nat.win.rvsimTest.getHdlLastVcd()) === stripVcdDate(wasm.win.rvsimTest.getHdlLastVcd()));
    {
      // vvp on Windows writes the dump with CRLF line ends.
      const v = nat.win.rvsimTest.getHdlLastVcd();
      check('A dump with CRLF line ends reads as the same text',
        nat.win.rvsimTest.hdlVcdFromBytes(new TextEncoder().encode(v.replace(/\n/g, '\r\n'))) === v);
    }
    nat.win.rvsimTest.hdlSeek(tn.steps.length);
    check('The LEDs show the switches (0x' + nat.win.rvsimTest.getLedState().toString(16) + ')', nat.win.rvsimTest.getLedState() === 0xad);

    // --- 3. A switch moved late in the recording ----------------------
    // The replay starts from a checkpoint, which the native vvp has to
    // save and restore exactly as the WASM one does.
    console.log('\n[3] An input change replays from a checkpoint');
    const at = Math.floor(tn.steps.length * 0.9);
    for (const p of [nat, wasm]) { p.win.rvsimTest.hdlSeek(at); p.win.rvsimTest.clearLog(); }
    const t2 = Date.now();
    nat.win.rvsimTest.setDipSwitches(0x0072);
    // The replay is joined onto the recording in place; it is done once the
    // recording's input timeline holds the change and nothing runs.
    const replayed = (win, v) => { const t = win.rvsimTest.getHdlTrace();
      return !!t && !win.eval("window.rvsimTest.hdlActivity.running") && !!t.timeline && t.timeline.stim.some(s => s.value === v); };
    await until(() => replayed(nat.win, 0x72), 120000);
    const tResim = Date.now() - t2;
    wasm.win.rvsimTest.setDipSwitches(0x0072);
    await until(() => replayed(wasm.win, 0x72), 120000);
    await sleep(200);
    const rn = nat.win.rvsimTest.getHdlTrace(), rw = wasm.win.rvsimTest.getHdlTrace();
    console.log('    native replay: ' + tResim + ' ms');
    check('The replay started from a checkpoint, not from reset',
      !consoleText(nat.doc).some(l => /from reset/.test(l)));
    check('Both engines record the same replay (' + rn.steps.length + ' instructions)',
      JSON.stringify(rn.steps) === JSON.stringify(rw.steps));
    nat.win.rvsimTest.hdlSeek(rn.steps.length);
    check('The LEDs follow the new switches (0x' + nat.win.rvsimTest.getLedState().toString(16) + ')',
      nat.win.rvsimTest.getLedState() === 0x72);

    // --- 4. Editing a file in the folder -------------------------------
    console.log('\n[4] The folder is read again when the window regains focus');
    nat.win.rvsimTest.clearLog();
    nat.win.dispatchEvent(new nat.win.Event('focus'));
    check('Nothing changed, so nothing is reloaded and the recording stays',
      (await nat.win.rvsimTest.hdlReadFolder()) === false && nat.win.rvsimTest.getHdlTrace() === rn &&
      !consoleText(nat.doc).some(l => /Reloaded/.test(l)));
    fs.appendFileSync(path.join(dir, EDIT), '\n// edited\n');
    fs.mkdirSync(path.join(dir, 'old'));
    fs.writeFileSync(path.join(dir, 'old', BACKUP), fs.readFileSync(path.join(RV, EDIT), 'utf8'));
    nat.win.dispatchEvent(new nat.win.Event('focus'));
    await nat.win.rvsimTest.hdlReadFolder();
    await sleep(50);
    const log4 = consoleText(nat.doc);
    check('An edited file is reloaded, and the console says which',
      log4.some(l => new RegExp('Reloaded from .*' + EDIT_RE + ' changed').test(l)));
    check('A second file declaring the same module is named in a warning',
      log4.some(l => { const m = new RegExp('More than one file .* declares (?:.*; )?' + EDIT_MODULE + ' \\(([^)]*)\\)').exec(l);
        return !!m && m[1].split(', ').sort().join() === [EDIT, 'old/' + BACKUP].sort().join(); }));
    check('The recording of the old sources is discarded', nat.win.rvsimTest.getHdlTrace() === null);
    nat.win.rvsimTest.hdlRemoveFile(BACKUP);
    nat.win.rvsimTest.clearLog();
    nat.win.dispatchEvent(new nat.win.Event('focus'));
    await nat.win.rvsimTest.hdlReadFolder();
    check('A file removed with × stays out when the folder is read again',
      !nat.win.rvsimTest.getHdlFiles().some(f => f.name === BACKUP));

    // --- 5. Errors and cancellation -----------------------------------
    console.log('\n[5] Compile errors and Reset');
    nat.win.rvsimTest.clearLog();
    fs.writeFileSync(path.join(dir, EDIT), fs.readFileSync(path.join(RV, EDIT), 'utf8').replace(/endmodule/, 'endmodul'));
    const bad = await nat.win.rvsimTest.hdlStartTrace(2000);
    check('A syntax error is reported with its file and line, and nothing runs',
      bad === null && consoleText(nat.doc).some(l => new RegExp(EDIT_RE + ':\\d+: error').test(l)));
    fs.copyFileSync(path.join(RV, EDIT), path.join(dir, EDIT));
    const long = nat.win.rvsimTest.hdlStartTrace(5000000).then(t => ({ t }), e => ({ e }));
    await sleep(800);
    nat.win.rvsimTest.hdlStopWorker();
    const ended = await long;
    check('Reset stops a native run as a cancellation', !!ended.e && ended.e.cancelled === true);
    if (process.platform !== 'win32') {
      await sleep(200);
      const vvp = path.join(NATIVE, 'vvp');
      const left = execSync('ps -eo args', { encoding: 'utf8' }).split('\n').filter(l => l.startsWith(vvp + ' '));
      check('…and leaves no vvp process behind', left.length === 0);
    }

    // --- 6. Resume, and the Wrapper-only waveform ----------------------
    // A checkpoint is taken 17 cycles before the end of every run, so a
    // Resume re-runs only the stretch it has to verify.
    console.log('\n[6] Resume from the checkpoint at the end; the Wrapper-only waveform');
    const vcdSame = (win, a, b) => {
      const p = win.rvsimTest.parseVcd(a), q = win.rvsimTest.parseVcd(b);
      return p.vars.length === q.vars.length && p.vars.every(v => {
        const c = p.changes.get(v.id) || { times: [], values: [] }, d = q.changes.get(v.id) || { times: [], values: [] };
        return c.times.join() === d.times.join() && c.values.join() === d.values.join();
      });
    };
    fs.rmSync(path.join(dir, 'old'), { recursive: true, force: true });
    const resumed = {};
    for (const [name, p] of [['native', nat], ['wasm', wasm]]) {
      p.win.rvsimTest.setHdlWaveTop(true);
      p.win.rvsimTest.hdlDiscardTrace();
      await p.win.rvsimTest.hdlStartTrace(8000);
      const vars = p.win.rvsimTest.parseVcd(p.win.rvsimTest.getHdlLastVcd()).vars.map(v => v.path);
      if (name === 'native') {
        check('The Wrapper-only waveform keeps CLK, PC, Instr, LED_OUT and the register aliases',
          ['CLK', 'dut.PC', 'dut.Instr', 'LED_OUT', 'x5_t0'].every(s => vars.some(v => v === s || v.endsWith('.' + s))));
        check('…and nothing inside RV', !vars.some(v => /\.RV1\./.test(v)));
      }
      p.win.rvsimTest.clearLog();
      p.win.rvsimTest.setStatus('');
      const calls = [];
      const orig = p.win.rvNative.hdlRun;
      p.win.rvNative.hdlRun = (...a) => { calls.push(a); return orig(...a); };
      await p.win.rvsimTest.hdlGrowTrace(10000);
      p.win.rvNative.hdlRun = orig;
      if (name === 'native') {
        const load = calls.filter(c => c[1] === 'vvp').map(c => c[3].find(x => /^\+CKLOAD=/.test(x)))[0];
        check('The Resume starts 17 cycles before the old end (' + load + ')', load === '+CKLOAD=7983');
      }
      const grown = { steps: JSON.stringify(p.win.rvsimTest.getHdlTrace().steps), vcd: p.win.rvsimTest.getHdlLastVcd() };
      p.win.rvsimTest.hdlDiscardTrace();
      await p.win.rvsimTest.hdlStartTrace(10000);
      resumed[name] = grown;
      if (name === 'native') {
        check('A Resume is the longer run from reset, recording and waveform',
          grown.steps === JSON.stringify(p.win.rvsimTest.getHdlTrace().steps) && vcdSame(p.win, grown.vcd, p.win.rvsimTest.getHdlLastVcd()));
      }
      p.win.rvsimTest.setHdlWaveTop(false);
    }
    check('Both engines resume to the same recording', resumed.native.steps === resumed.wasm.steps);

    // --- 7. Run in chunks, taking input while it runs ---------------------
    console.log('\n[7] Run records in chunks and takes input while it runs');
    {
      const { win, doc } = nat;
      const st = () => doc.getElementById('statusBar').textContent;
      const archOf = t => JSON.stringify(t.steps.map(s => [s.cyc, s.pc, s.instr, s.regw, s.memw, s.per]));
      const fresh = async () => { win.rvsimTest.resetAll(); await win.rvsimTest.loadExample('dip_led'); win.rvsimTest.setDipSwitches(0xad); };
      win.rvsimTest.setHdlDumpVcd(false);
      win.rvsimTest.setHdlWaveTop(false);
      win.rvsimTest.setHdlCycles(100000);
      await fresh();
      const run = win.rvsimTest.runHdlSimulation();
      check('Run shows its progress chunk by chunk', await until(() => /running - cycle/.test(st()), 60000));
      await until(() => win.rvsimTest.getHdlTrace() && win.rvsimTest.getHdlTrace().budget > 33000, 60000);
      win.rvsimTest.setDipSwitches(0x72);
      const ledSoon = await until(() => win.rvsimTest.getLedState() === 0x72, 5000);
      await run;
      let t = win.rvsimTest.getHdlTrace();
      check('A switch moved while it runs takes effect while it runs', ledSoon);
      check('…and is on the timeline at the cycle shown (' + JSON.stringify(t.timeline.stim) + ')',
        t.timeline.stim.length === 1 && t.timeline.stim[0].cycle > 30000 && t.budget === 100000);
      const arch = archOf(t), stim = t.timeline.stim.slice();
      win.rvsimTest.hdlDiscardTrace();
      win.rvsimTest.hdlSetStim(stim);
      check('…and the recording is the one a run from reset with that timeline makes',
        archOf(await win.rvsimTest.hdlBuildTrace(100000, { quiet: true })) === arch);

      await fresh();
      const r2 = win.rvsimTest.runHdlSimulation();
      await until(() => win.rvsimTest.getHdlTrace() && win.rvsimTest.getHdlTrace().budget > 25000, 60000);
      // LED[8], the divided clock, blinks while it runs and holds its level
      // when the clock stops.
      const clk = () => doc.getElementById('led8').classList.contains('on');
      const blink = new Set();
      for (let i = 0; i < 40; i++) { blink.add(clk()); await sleep(20); }
      win.rvsimTest.toggleRunPause();
      await r2;
      const held = new Set();
      for (let i = 0; i < 20; i++) { win.rvsimTest.updatePeripherals(); held.add(clk()); await sleep(20); }
      check('The divided-clock LED blinks while it runs, and holds its level once paused', blink.size === 2 && held.size === 1);
      const b1 = win.rvsimTest.getHdlTrace().budget;
      check('Pause stops it part-way (' + b1 + ')', b1 < 100000 && /paused/.test(st()));
      await win.rvsimTest.runHdlSimulation();
      check('Run then carries on for another Cycles per Run', win.rvsimTest.getHdlTrace().budget === b1 + 100000);

      await fresh();
      const bpLine = win.rvsimTest.editor.value.split('\n').findIndex(l => /^\s*sw\s+s4/.test(l)) + 1;
      win.rvsimTest.toggleBreakpoint(bpLine);
      await win.rvsimTest.runHdlSimulation();
      await sleep(300);
      t = win.rvsimTest.getHdlTrace();
      check('…and the status line names that line (' + st().slice(0, 60) + ')', new RegExp('stopped at breakpoint \\(line ' + bpLine + ',').test(st()));
      check('A breakpoint stops it on its line, in the first chunk (' + t.budget + ' cycles)',
        bpLine > 0 && win.rvsimTest.sourceLineForPc(t.steps[win.rvsimTest.getHdlIndex()].pc) === bpLine && t.budget < 100000);
      win.rvsimTest.toggleBreakpoint(bpLine);

      await fresh();
      win.rvsimTest.setClkDivBits(16);                         // 1.53 kHz
      win.rvsimTest.setRunPace('real');
      const r3 = win.rvsimTest.runHdlSimulation();
      await until(() => /running - cycle/.test(st()), 60000);
      await sleep(1500);
      const shownAt = win.eval("window.rvsimTest.hdlCurrentCycle()");
      win.rvsimTest.setDipSwitches(0x5a);
      const ledRt = await until(() => win.rvsimTest.getLedState() === 0x5a, 3000);
      win.rvsimTest.toggleRunPause();
      await r3;
      check('At Real time it is shown at the clock (cycle ' + shownAt + ' after about 1.5 s)', shownAt > 1000 && shownAt < 5000);
      check('…and a switch moved then shows within 3 s', ledRt);
      win.rvsimTest.setRunPace('max');
      win.rvsimTest.setClkDivBits(5);

      win.rvsimTest.resetAll();
      const litAfterReset = await until(() => (win.rvsimTest.updatePeripherals(), clk()), 2000);
      check('…and is lit after Reset' + (litAfterReset ? '' : ' (' + win.eval("JSON.stringify({ running: window.rvsimTest.run.running, live: !!window.rvsimTest.hdlActivity.live, chunked: !!window.rvsimTest.hdlActivity.chunked, play: !!window.rvsimTest.hdlActivity.play, lit: window.rvsimTest.ui.clockLedLit })") + ')'), litAfterReset);

      await fresh();
      win.rvsimTest.setHdlTrace(false);
      const r4 = win.rvsimTest.runHdlSimulation();
      // LED[15:9] show PC[8:2], which without the trace is the PC each chunk ends at.
      const pcLeds = () => [15, 14, 13, 12, 11, 10, 9].map(b => doc.getElementById('led' + b).classList.contains('on') ? 1 : 0).join('');
      const pcsSeen = new Set(), ledsMatch = [];
      while (!(win.rvsimTest.getHdlTrace() && win.rvsimTest.getHdlTrace().budget > 33000) && pcsSeen.size < 50) {
        await sleep(30);
        const pcNow = win.eval("window.rvsimTest.cpu.pc") >>> 0;
        if (win.rvsimTest.getHdlTrace() && win.rvsimTest.getHdlTrace().budget) { pcsSeen.add(pcNow); ledsMatch.push(pcLeds() === ((pcNow >>> 2) & 0x7F).toString(2).padStart(7, '0')); }
      }
      win.rvsimTest.setDipSwitches(0x33);
      const ledNt = await until(() => win.rvsimTest.getLedState() === 0x33, 5000);
      await r4;
      check('Without the trace too', ledNt);
      check('…and the PC LEDs follow the run (' + [...pcsSeen].map(x => x.toString(16)).join(' ') + ')',
        pcsSeen.size >= 2 && ledsMatch.every(Boolean));
      check('…and the summary leaves out an instruction count it does not have', !/0 instructions/.test(st()) && /100,000 cycles/.test(doc.body.textContent));

      // Real time without the trace: what is shown keeps to the paced clock,
      // not to the end of the recording.
      await fresh();
      win.rvsimTest.setHdlTrace(false);
      win.rvsimTest.setClkDivBits(16);                         // 1.53 kHz
      win.rvsimTest.setRunPace('real');
      const r6 = win.rvsimTest.runHdlSimulation();
      await until(() => /running - cycle/.test(st()), 60000);
      await sleep(1500);
      const shownNt = win.eval("window.rvsimTest.hdlCurrentCycle()"), recNt = win.rvsimTest.getHdlTrace().budget;
      win.rvsimTest.setDipSwitches(0x66);
      const ledPaced = await until(() => win.rvsimTest.getLedState() === 0x66, 3000);
      win.rvsimTest.toggleRunPause();
      await r6;
      const stimNt = win.rvsimTest.getHdlTrace().timeline.stim;
      check('At Real time without the trace it is shown at the clock (cycle ' + shownNt + ', recorded to ' + recNt + ')',
        shownNt > 1000 && shownNt < 5000 && recNt - shownNt < 2000);
      check('…and a switch moved then shows within 3 s, at the cycle shown (' + JSON.stringify(stimNt) + ')',
        ledPaced && stimNt.length === 1 && Math.abs(stimNt[0].cycle - shownNt) < 1000);

      // At 100 Hz or less, the testbench reports every PC change (+PCLOG).
      await fresh();
      win.rvsimTest.setClkDivBits(20);                         // 95 Hz
      const r7 = win.rvsimTest.runHdlSimulation();
      const pcsSlow = new Set();
      await until(() => /running - cycle/.test(st()), 60000);
      for (let i = 0; i < 30; i++) { await sleep(50); pcsSlow.add(win.eval("window.rvsimTest.cpu.pc") >>> 0); }
      win.rvsimTest.toggleRunPause();
      await r7;
      // Every PC change is reported, so the program's first instructions each
      // have their own record; sampling what is shown would catch them only if
      // it started within their first 100 ms.
      const pcEarly = new Set(win.rvsimTest.getHdlTrace().pre.filter(e => e[0] === 'C' && parseInt(e[1][0], 10) < 20).map(e => e[1][1]));
      check('…and at a clock slow enough to watch, the PC LEDs show every instruction (' + pcEarly.size +
        ' PCs in the first 20 cycles; ' + pcsSlow.size + ' shown in 1.5 s)', pcEarly.size >= 6 && pcsSlow.size >= 2);
      win.rvsimTest.setRunPace('max');
      win.rvsimTest.setClkDivBits(5);
      win.rvsimTest.setHdlTrace(true);

      await fresh();
      win.rvsimTest.setHdlDumpVcd(true);
      win.rvsimTest.setHdlWaveTop(true);
      win.rvsimTest.setHdlCycles(20000);
      await win.rvsimTest.runHdlSimulation();
      const wv = win.rvsimTest.getHdlLastVcd(), wa = archOf(win.rvsimTest.getHdlTrace());
      win.rvsimTest.hdlDiscardTrace();
      await win.rvsimTest.hdlBuildTrace(20000, { quiet: true });
      check('With the waveform on, a run in chunks records the waveform and recording one run would',
        wa === archOf(win.rvsimTest.getHdlTrace()) && vcdSame(win, wv, win.rvsimTest.getHdlLastVcd()));

      // A longer run keeps only about the last 50,000 cycles of the
      // waveform, and what it keeps is what a run from reset records there.
      // What the page shows while it runs is carried on from one chunk to the
      // next; it must be what showing that point from scratch shows.
      await fresh();
      win.rvsimTest.setHdlCycles(90000);
      const seen = [];
      const r5 = win.rvsimTest.runHdlSimulation();
      await until(() => {
        const t = win.rvsimTest.getHdlTrace();
        if (t && win.rvsimTest.getHdlIndex() > 0 && t.budget > 25000 * (seen.length + 1))
          seen.push({ i: win.rvsimTest.getHdlIndex(), regs: Array.from(win.rvsimTest.getRegs()).join(), led: win.rvsimTest.getLedState() });
        return seen.length >= 3;
      }, 120000);
      await r5;
      const again = seen.map(s => { win.rvsimTest.hdlSeek(s.i); return Array.from(win.rvsimTest.getRegs()).join() === s.regs && win.rvsimTest.getLedState() === s.led; });
      check('What it shows while it runs is that point of the recording (' + seen.map(s => s.i).join(', ') + ')',
        seen.length === 3 && again.every(Boolean));
      const span = v => {
        const p = win.rvsimTest.parseVcd(v), tick = win.rvsimTest.waveTicksPerCycle(p);
        const at = +/\$enddefinitions[\s\S]*?^#(\d+)$/m.exec(v)[1];
        return { p, at, cycles: (p.endTime - at) / tick };
      };
      const ch = span(win.rvsimTest.getHdlLastVcd());
      win.rvsimTest.hdlDiscardTrace();
      await win.rvsimTest.hdlBuildTrace(90000, { quiet: true });
      const rs = span(win.rvsimTest.getHdlLastVcd());
      const from = Math.max(ch.at, rs.at);
      const tailOf = (p, id) => {
        const c = p.changes.get(id) || { times: [], values: [] };
        let k = 0;
        while (k < c.times.length && c.times[k] <= from) k++;
        return (k ? c.values[k - 1] : '') + '|' + c.times.slice(k).join() + '|' + c.values.slice(k).join();
      };
      check('A 90,000-cycle run keeps the waveform of its last ' + Math.round(ch.cycles) + ' cycles',
        ch.cycles >= 50000 && ch.cycles <= 62500 && rs.cycles >= 50000 && rs.cycles <= 62500);
      check('…the same as a run from reset over the cycles both keep',
        ch.p.vars.length === rs.p.vars.length && ch.p.vars.every(v => tailOf(ch.p, v.id) === tailOf(rs.p, v.id)));
      win.rvsimTest.setHdlWaveTop(false);
    }

    fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) {
    console.error(e);
    failed++;
  }
  console.log('\n===========================================================');
  console.log('Results: ' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}, 500);