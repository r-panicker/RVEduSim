// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

/*
 * Verilator in the desktop app, through the page's own HDL flow: the
 * Simulator setting, a build (cached by content), runs that record what
 * Icarus records, input changes and Resume, the Wrapper-only waveform, a
 * compile error, Reset during a build, the status line during a build, and
 * checkpoints: Resume and an input change replayed from one, the waveform
 * built from one, and a checkpoint that does not reproduce the recording.
 * In a browser the setting is shown and disabled. Also times Icarus against
 * Verilator through the page, waveform on and off.
 *
 * Needs Rust (cargo builds rvnative-bridge, which it runs through), native
 * builds of both (desktop/scripts/build-iverilog.sh and build-verilator.sh,
 * into desktop/iverilog/<os>-<arch> and desktop/verilator/<os>-<arch>), and
 * a C++20 compiler (or RVSIM_FORCE_ZIG=1 with the network, which fetches Zig
 * into the test's cache).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');
const { installExamplesFetch } = require('./examples_fetch');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
// The RTL core, or the prebuilt one in examples/hdl (see core_dir.js). The
// checks that need a particular RTL module are left out with the prebuilt one.
const { dir: RV, prebuilt: PREBUILT } = require('./core_dir').coreOrPrebuilt();
const EDIT = PREBUILT ? 'RV_reference.v' : 'ALU.v';
const EDIT_RE = EDIT.replace(/\./g, '\\.');
const ENGINE = process.env.HDL_ENGINE_DIR || path.join(ROOT, 'vendor', 'verisim');
const { createRunner, createVerilator, findBinDir, findVerilator, readFolder, icarusDirs, verilatorDirs } = require('./native_bridge');
const OS = { darwin: 'mac', win32: 'win' }[process.platform] || process.platform;
const NATIVE = findBinDir(icarusDirs());
const VL_ROOT = findVerilator(verilatorDirs());

const html = require('./page').html();
const CM6 = fs.readFileSync(path.join(__dirname, 'cm6_bundle.min.js'), 'utf8');
const DESIGN = ['ALU.v', 'Decoder.v', 'Extend.v', 'MCycle.v', 'PC_Logic.v', 'ProgramCounter.v',
                'RegFile.v', 'Shifter.v', 'RV.v', 'Wrapper.v'];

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
function makePage(runner, folder, vl, src) {
  const timing = { ms: {} };
  const dom = new JSDOM(src || html, {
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
      const progressCbs = [], liveCbs = [];
      window.rvNative = vl === 'browser' ? undefined : {
        icarus: true, icarusVersion: 'test', platform: process.platform, rememberedFolder: null,
        async hdlRun(id, tool, files, args, opts) {
          const t0 = Date.now();
          try { return await runner.run(id, tool, files, args, opts); }
          finally { timing.ms[tool] = (timing.ms[tool] || 0) + Date.now() - t0; }
        },
        hdlKill: id => { runner.kill(id); if (vl) vl.kill(id); },
        verilator: !!vl,
        vlBuild: (id, files, opts) => vl.build(id, files, opts, e => progressCbs.forEach(cb => cb(id, e))),
        vlRun: (id, key, files, args, opts) => vl.run(id, key, files, args, opts),
        onVlProgress: cb => progressCbs.push(cb),
        vlLive: (id, key, files, args, opts) => vl.runLive(id, key, files, args, opts, d => liveCbs.forEach(cb => cb(id, d))),
        vlLiveSend: async (id, line) => vl.liveSend(id, line),
        vlLiveRead: async (id, name, max) => vl.liveRead(id, name, max),
        onVlLiveData: cb => liveCbs.push(cb),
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

// The architectural record of a run, without the peripheral events at
// cycle 1, where Icarus reports outputs leaving x and Verilator, being
// two-state, has nothing to report.
const arch = t => JSON.stringify(t.steps.map(s => [s.cyc, s.pc, s.instr, s.regw, s.memw]));

// [8], run in a process of its own (see below): the pages of the other
// sections fill this one's heap, and jsdom does not give it back.
async function checkpointSection(dir, cache) {
  const vl = createVerilator({ root: VL_ROOT, cacheDir: cache });
  // The same page with the checkpoint module left out: every replay from reset.
  // The bundler may rename `state` (state2) when another module's name collides.
  const noCk = html.replace(/let ck = ["']off["'] in (\w+) \? null : \1;/, 'let ck = null;');
  check('(the page can be built without checkpoints, for reference)', noCk !== html);
  const cp = makePage(createRunner(NATIVE), { next: dir }, vl);
  const cq = makePage(createRunner(NATIVE), { next: dir }, vl, noCk);
  await sleep(1500);
  const fresh = async (x, cycles) => {
    x.win.rvsimTest.resetAll();
    x.win.rvsimTest.setHdlCycles(cycles);
    await x.win.rvsimTest.loadExample('dip_led');
    x.win.rvsimTest.setDipSwitches(0x00ad);
  };
  for (const x of [cp, cq]) {
    x.win.rvsimTest.setHdlSimulator('verilator');
    await x.win.rvsimTest.hdlPickFolder();
    x.win.rvsimTest.setHdlDumpVcd(false);
    x.win.rvsimTest.setHdlLiveWave('pause');
    await fresh(x, 500000);
  }
  const seen7 = [];
  const watch7 = setInterval(() => {
    const s = cp.doc.getElementById('statusBar').textContent;
    if (seen7[seen7.length - 1] !== s) seen7.push(s);
  }, 5);
  const ks = t => (t.vlCks || []).map(c => c.k).join();
  await cp.win.rvsimTest.runHdlSimulation();
  let ct = cp.win.rvsimTest.getHdlTrace();
  check('A run keeps its two newest checkpoints (' + ks(ct) + ')', ks(ct) === '400000,200000');
  let ms = Date.now();
  await cp.win.rvsimTest.runHdlSimulation();
  console.log('    Resume to 1,000,000 cycles: ' + (Date.now() - ms) + ' ms');
  ct = cp.win.rvsimTest.getHdlTrace();
  check('Resume replays from the newest checkpoint before the end',
    seen7.some(s => /replaying cycles 400,000 to 500,000/.test(s)));
  check('…and then holds the two newest of the longer recording (' + ks(ct) + ')', ks(ct) === '800000,600000');
  await fresh(cq, 1000000);
  await cq.win.rvsimTest.runHdlSimulation();
  check('The joined recording is the one a run from reset makes (' + ct.steps.length + ' instructions)',
    ct.budget === 1000000 && arch(ct) === arch(cq.win.rvsimTest.getHdlTrace()));
  check('…with no warning', !consoleText(cp.doc).some(l => /did not match/.test(l)));

  cp.win.rvsimTest.hdlSeek(ct.steps.length - 30000);
  seen7.length = 0;
  cp.win.rvsimTest.setDipSwitches(0x0072);
  await until(() => seen7.some(s => /simulating/.test(s)) &&
    !/simulating/.test(cp.doc.getElementById('statusBar').textContent), 60000);
  await sleep(300);
  ct = cp.win.rvsimTest.getHdlTrace();
  check('A switch moved while paused replays from the checkpoint before it',
    seen7.some(s => /simulating cycles 800000 to/.test(s)));
  cq.win.rvsimTest.hdlDiscardTrace();
  cq.win.rvsimTest.hdlSetStim(ct.timeline.stim);
  const cr = await cq.win.rvsimTest.hdlBuildTrace(ct.budget, { quiet: true });
  check('…and records what a replay from reset records', !!cr && arch(cr) === arch(ct));
  cp.win.rvsimTest.hdlSeek(ct.steps.length);
  check('…with the LEDs following (0x' + cp.win.rvsimTest.getLedState().toString(16) + ')', cp.win.rvsimTest.getLedState() === 0x72);

  // The design's signals: the testbench's own trace bookkeeping differs,
  // since a replay from a checkpoint prints its records to be checked.
  // Compared signal by signal: two whole waveforms as text do not fit in
  // this process beside everything else it holds.
  const sameDut = () => {
    const a = cp.win.rvsimTest.parseVcd(cp.win.rvsimTest.getHdlLastVcd() || ''), b = cq.win.rvsimTest.parseVcd(cq.win.rvsimTest.getHdlLastVcd() || '');
    let n = 0, changes = 0;
    for (const [name, s] of a.byPath) {
      if (!/\.dut\./.test(name)) continue;
      const t = b.byPath.get(name);
      if (!t) return false;
      const x = a.changes.get(s.id) || { times: [], values: [] }, y = b.changes.get(t.id) || { times: [], values: [] };
      if (x.times.length !== y.times.length || x.times.some((v, i) => v !== y.times[i] || x.values[i] !== y.values[i])) return false;
      n++;
      changes += x.times.length;
    }
    return n > 20 && changes > 50000;
  };
  for (const x of [cp, cq]) { x.win.rvsimTest.setHdlDumpVcd(true); x.win.rvsimTest.setHdlWaveTop(true); await fresh(x, 700000); }
  await cp.win.rvsimTest.runHdlSimulation();
  await cq.win.rvsimTest.runHdlSimulation();
  check('The waveform built on Pause, from a checkpoint, shows the design as one built from reset does', sameDut());
  for (const x of [cp, cq]) {
    x.win.rvsimTest.setHdlLiveWave('live');
    await fresh(x, 700000);
    await x.win.rvsimTest.runHdlSimulation();
  }
  seen7.length = 0;
  await cp.win.rvsimTest.runHdlSimulation();
  await cq.win.rvsimTest.runHdlSimulation();
  check('Resume with the waveform followed live starts from a checkpoint before the waveform\'s window',
    seen7.some(s => /replaying cycles 600,000 to 700,000/.test(s)));
  check('…and its waveform and recording are those of a run from reset',
    sameDut() && arch(cp.win.rvsimTest.getHdlTrace()) === arch(cq.win.rvsimTest.getHdlTrace()));

  // A checkpoint that does not reproduce the recording: the PC is saved last.
  // (The Wrapper-only waveform stays: turning it off would select another model.)
  for (const x of [cp, cq]) {
    x.win.rvsimTest.setHdlLiveWave('pause');
    x.win.rvsimTest.setHdlDumpVcd(false);
    await fresh(x, 700000);
    await x.win.rvsimTest.runHdlSimulation();
  }
  ct = cp.win.rvsimTest.getHdlTrace();
  // The prebuilt netlist saves its flip-flops in another order, so there
  // every saved value is changed.
  for (const c of ct.vlCks) {
    const lines = c.txt.split('\n');
    // On Windows the file has CRLF line ends; the \r stays where it is.
    if (PREBUILT) {
      for (let i = 0; i < lines.length; i++)
        lines[i] = lines[i].replace(/([01])(\r?)$/, (m, v, r) => (v === '0' ? '1' : '0') + r);
    } else {
      const i = lines.length - 2;
      lines[i] = lines[i].replace(/([01]{3})(\r?)$/, (m, v, r) => (v === '000' ? '100' : '000') + r);
    }
    c.txt = lines.join('\n');
  }
  await cp.win.rvsimTest.runHdlSimulation();
  await cq.win.rvsimTest.runHdlSimulation();
  check('A checkpoint that does not reproduce the recording is reported',
    consoleText(cp.doc).some(l => /did not match the recording/.test(l)));
  check('…the run is replayed from reset, and is right', arch(cp.win.rvsimTest.getHdlTrace()) === arch(cq.win.rvsimTest.getHdlTrace()));
  check('…and checkpoints stay off for those sources', !cp.win.rvsimTest.getHdlTrace().vlCks);

  // A design that sets its initial values with <= overrides the restore.
  if (PREBUILT) { clearInterval(watch7); return; }
  const pcSrc = fs.readFileSync(path.join(RV, 'ProgramCounter.v'), 'utf8');
  const oldPc = pcSrc.replace(/output reg \[31:0\] PC = PC_INIT\s*\);/, 'output reg [31:0] PC\n    );\n    initial begin\n        PC <= PC_INIT;\n    end');
  check('(the old ProgramCounter can be rebuilt for this)', oldPc !== pcSrc);
  fs.writeFileSync(path.join(dir, 'ProgramCounter.v'), oldPc);
  cp.win.rvsimTest.clearLog();
  for (const x of [cp, cq]) await fresh(x, 500000);
  await cp.win.rvsimTest.runHdlSimulation();
  await cp.win.rvsimTest.runHdlSimulation();
  cq.win.rvsimTest.setHdlCycles(1000000);
  await cq.win.rvsimTest.runHdlSimulation();
  check('Verilator warns about the <= in an initial block', consoleText(cp.doc).some(l => /Verilator MULTIDRIVEN/.test(l)));
  check('…the replay from its checkpoint does not match and is run again from reset',
    consoleText(cp.doc).some(l => /did not match the recording/.test(l)));
  check('…and the recording is still right', arch(cp.win.rvsimTest.getHdlTrace()) === arch(cq.win.rvsimTest.getHdlTrace()));
  fs.copyFileSync(path.join(RV, 'ProgramCounter.v'), path.join(dir, 'ProgramCounter.v'));
  clearInterval(watch7);

}

if (process.argv[2] === '--checkpoints') {
  setTimeout(async () => {
    try { await checkpointSection(process.argv[3], process.argv[4]); }
    catch (e) { console.error(e); failed++; }
    console.log('checkpoints: ' + passed + ' passed, ' + failed + ' failed');
    process.exit(0);
  }, 500);
} else setTimeout(async () => {
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'rvsim-vlcache-'));
  try {
    console.log('===========================================================');
    console.log('⚡ VERILATOR (the desktop app) THROUGH THE PAGE');
    console.log('===========================================================');
    if (!NATIVE || !VL_ROOT) {
      check('Native Icarus and Verilator builds are present (desktop/scripts/build-iverilog.sh and build-verilator.sh)', false);
      throw new Error('no native builds');
    }
    console.log('  ' + fs.readFileSync(path.join(VL_ROOT, 'VERSION'), 'utf8').trim());

    console.log('\n[1] The Simulator setting');
    const plain = makePage(createRunner(NATIVE), { next: RV }, 'browser');
    await sleep(1500);
    const psel = plain.doc.getElementById('hdlSimulator');
    check('In a browser the setting is there, disabled', !!psel && psel.disabled && psel.value === 'icarus');
    check('…with a tooltip saying it needs the desktop app',
      /only in the desktop app/.test(plain.doc.getElementById('hdlSimulatorRow').title));

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rvsim-folder-'));
    for (const f of fs.readdirSync(RV)) if (/\.v$/.test(f)) fs.copyFileSync(path.join(RV, f), path.join(dir, f));
    // A register file that reads with <=, so that there is a warning to count.
    if (!PREBUILT) fs.writeFileSync(path.join(dir, 'RegFile.v'),
      fs.readFileSync(path.join(RV, 'RegFile.v'), 'utf8').replace(/RD([12]) = /g, 'RD$1 <= '));
    const vl = createVerilator({ root: VL_ROOT, cacheDir: cache });
    const ic = makePage(createRunner(NATIVE), { next: dir }, null);
    const p = makePage(createRunner(NATIVE), { next: dir }, vl);
    const { win, doc } = p;
    await sleep(1500);
    const sel = doc.getElementById('hdlSimulator');
    check('In the app it can be chosen', !!sel && !sel.disabled);
    win.rvsimTest.setHdlSynth(true);
    doc.getElementById('hdlSynth').checked = true;
    win.rvsimTest.setHdlSimulator('verilator');
    check('Choosing Verilator hides post-synthesis simulation and turns it off',
      doc.getElementById('hdlSynthCard').style.display === 'none' && !doc.getElementById('hdlSynth').checked);
    check('The choice is remembered', win.localStorage.getItem('rvsim.hdlSimulator') === 'verilator');

    for (const q of [ic, p]) {
      await q.win.rvsimTest.hdlPickFolder();
      await q.win.rvsimTest.loadExample('dip_led');
      q.win.rvsimTest.setDipSwitches(0x00ad);
    }

    console.log('\n[2] A build and a run');
    const seen = new Set();
    const watch = setInterval(() => seen.add(doc.getElementById('statusBar').textContent), 25);
    let t0 = Date.now();
    const tv = await win.rvsimTest.hdlStartTrace(40000);
    const tBuild = Date.now() - t0;
    clearInterval(watch);
    const log2 = consoleText(doc);
    console.log('    first build and 40,000 cycles: ' + tBuild + ' ms');
    if (!tv) console.log('    the build or run failed; the console says:\n      ' + log2.slice(-30).join('\n      '));
    check('The status line follows the build (' + [...seen].filter(s => /Verilator/.test(s)).length + ' messages)',
      [...seen].some(s => /Verilator: compiling the model \(\d+ of \d+ files\)/.test(s)) && [...seen].some(s => /Verilator: linking/.test(s)));
    check('The console says Verilator is two-state', log2.some(l => /two-state logic/.test(l)));
    check('…and how long the build took', log2.some(l => /Verilator build [\d.]+ s/.test(l)));
    if (!PREBUILT) check('Its warnings are counted by kind', log2.some(l => /Verilator COMBDLY ×\d+: /.test(l)));
    const ti = await ic.win.rvsimTest.hdlStartTrace(40000);
    check('It records the same ' + (tv ? tv.steps.length : 0) + ' instructions, register and memory writes as Icarus',
      !!tv && !!ti && arch(tv) === arch(ti));
    win.rvsimTest.hdlSeek(tv.steps.length);
    check('The LEDs show the switches (0x' + win.rvsimTest.getLedState().toString(16) + ')', win.rvsimTest.getLedState() === 0xad);
    win.rvsimTest.clearLog();
    win.rvsimTest.hdlDiscardTrace();
    t0 = Date.now();
    await win.rvsimTest.hdlStartTrace(40000);
    console.log('    again, model cached: ' + (Date.now() - t0) + ' ms');
    check('The same sources reuse the model', consoleText(doc).some(l => /Reusing the compiled design|Reusing the Verilator model/.test(l)));
    check('Verilator\'s end-of-run report stays out of the console',
      !consoleText(doc).some(l => /S i m u l a t i o n|Verilator: \$finish|Verilog \$finish/.test(l)));

    console.log('\n[3] An input change, and Resume');
    const before = win.rvsimTest.getHdlTrace();
    win.rvsimTest.hdlSeek(Math.floor(before.steps.length * 0.9));
    win.rvsimTest.setDipSwitches(0x0072);
    // The replay is joined onto the recording in place; it is done once the
    // recording's input timeline holds the change and nothing runs.
    await until(() => { const t = win.rvsimTest.getHdlTrace();
      return !!t && !win.eval("window.rvsimTest.hdlActivity.running") && !!t.timeline && t.timeline.stim.some(s => s.value === 0x72); }, 120000);
    await sleep(200);
    win.rvsimTest.hdlSeek(win.rvsimTest.getHdlTrace().steps.length);
    check('A switch change replays, and the LEDs follow (0x' + win.rvsimTest.getLedState().toString(16) + ')', win.rvsimTest.getLedState() === 0x72);
    const n0 = win.rvsimTest.getHdlTrace().budget;
    await win.rvsimTest.hdlGrowTrace(n0 + 2000);
    check('Resume extends the recording', win.rvsimTest.getHdlTrace().budget === n0 + 2000);

    console.log('\n[4] The Wrapper-only waveform');
    win.rvsimTest.setHdlWaveTop(true);
    win.rvsimTest.hdlDiscardTrace();
    await win.rvsimTest.hdlStartTrace(4000);
    const vars = win.rvsimTest.parseVcd(win.rvsimTest.getHdlLastVcd()).vars.map(v => v.path);
    check('It keeps CLK, PC, Instr, LED_OUT and the register aliases',
      ['CLK', 'dut.PC', 'dut.Instr', 'LED_OUT', 'x5_t0'].every(s => vars.some(v => v === s || v.endsWith('.' + s))));
    check('…and nothing inside RV', vars.length > 0 && !vars.some(v => /\.RV1\./.test(v)));
    win.rvsimTest.setHdlWaveTop(false);

    console.log('\n[5] Errors and Reset');
    win.rvsimTest.clearLog();
    // On Windows Verilator's log arrives with CRLF line ends.
    win.rvsimTest.hdlReportVerilator('%Error: x.v:1:2: crlf check\r\n%Error: Exiting due to 1 error(s)\r\n');
    check('An error in a CRLF log is reported',
      await until(() => consoleText(doc).some(l => /x\.v:1:2: crlf check$/.test(l)), 2000));
    win.rvsimTest.clearLog();
    fs.writeFileSync(path.join(dir, EDIT), fs.readFileSync(path.join(RV, EDIT), 'utf8').replace(/endmodule/, 'endmodul'));
    const bad = await win.rvsimTest.hdlStartTrace(2000);
    check('A syntax error is reported with its file and line, and nothing runs',
      bad === null && consoleText(doc).some(l => new RegExp(EDIT_RE + ':\\d+:\\d+: ').test(l)));
    fs.writeFileSync(path.join(dir, EDIT), fs.readFileSync(path.join(RV, EDIT), 'utf8') + '\n// changed\n');
    const pending = win.rvsimTest.hdlStartTrace(2000).then(t => ({ t }), e => ({ e }));
    await until(() => /Verilator: (translating|compiling)/.test(doc.getElementById('statusBar').textContent), 20000);
    win.rvsimTest.hdlStopWorker();
    const ended = await pending;
    check('Reset during a build cancels it', !!ended.e && ended.e.cancelled === true);
    // The page is told at once; the processes are killed beside it.
    const compilers = () => process.platform === 'win32' ? [] : execSync('ps -eo stat,args', { encoding: 'utf8' }).split('\n')
      .filter(l => !/^\s*Z/.test(l) && /verilator_bin|cc1plus|rvsim-vl-/.test(l) && !/ps -eo/.test(l));
    const k0 = Date.now();
    await until(() => compilers().length === 0, 20000);
    const left = compilers();
    check('…and leaves no compiler running (' + left.length + ' after ' + (Date.now() - k0) + ' ms)', left.length === 0);
    fs.copyFileSync(path.join(RV, EDIT), path.join(dir, EDIT));

    // A function of its own, so that the recordings this section's runs
    // resolve with are collected when it returns: an async function's
    // locals stay reachable while it runs, block or no block, and together
    // they are over a gigabyte, where Windows gives Node a 4 GB heap.
    await (async () => {
      console.log('\n[6] Live runs');
      const steps2arch = t => arch(t);
      win.rvsimTest.setHdlSimulator('icarus');
      check('Icarus keeps 200,000 cycles per run', doc.getElementById('hdlCycles').value === '200000');
      win.rvsimTest.setHdlSimulator('verilator');
      check('Verilator defaults to 20,000,000', doc.getElementById('hdlCycles').value === '20000000');
      check('The waveform setting shows with Verilator', doc.getElementById('hdlLiveWaveRow').style.display === 'flex');
      win.rvsimTest.setHdlDumpVcd(true);
      win.rvsimTest.setHdlCycles(300000);
      win.rvsimTest.resetAll();
      await win.rvsimTest.loadExample('dip_led');
      win.rvsimTest.setDipSwitches(0x00ad);
      // A fresh live run, with the switches moved while it runs.
      const liveRun = win.rvsimTest.runHdlSimulation();
      await until(() => win.rvsimTest.getHdlTrace() && win.rvsimTest.getHdlTrace().steps.length > 20000, 60000);
      const movedAt = win.rvsimTest.getHdlTrace().steps.length;
      win.rvsimTest.setDipSwitches(0x0072);
      await liveRun;
      const lt = win.rvsimTest.getHdlTrace();
      const st = win.hdlGetStim ? win.hdlGetStim() : null;
      console.log('    live run: ' + lt.budget + ' cycles, switches moved after ' + movedAt + ' instructions');
      check('A live run records to its cycle limit', lt.budget === 300000 && lt.steps.length > 250000);
      win.rvsimTest.hdlSeek(lt.steps.length);
      check('The switch change took effect while it ran (LED 0x' + win.rvsimTest.getLedState().toString(16) + ')', win.rvsimTest.getLedState() === 0x72);
      check('…and is on the input timeline at the cycle the model applied it',
        lt.timeline.stim.length === 1 && lt.timeline.stim[0].value === 0x72 && lt.timeline.stim[0].cycle > 1000);
      const liveArch = steps2arch(lt);
      const replay = await win.rvsimTest.hdlBuildTrace(300000, { quiet: true });
      check('A replay of that timeline from reset records the same run', !!replay && steps2arch(replay) === liveArch);
      check('The waveform was built on Pause and covers the last 50,000 cycles',
        !!win.rvsimTest.getHdlLastVcd() && /#2500000\b|#25000\d{2}/.test(win.rvsimTest.getHdlLastVcd().slice(0, 200000)) && win.rvsimTest.parseVcd(win.rvsimTest.getHdlLastVcd()).vars.length > 50);
      {
        // The model must stop writing it, not only the page stop reading it:
        // a dump left running fills /tmp at about 150 MB a second.
        const said = () => consoleText(doc).some(l => /too fast to follow/.test(l));
        win.rvsimTest.setHdlCycles(20000000);
        win.rvsimTest.resetAll();
        win.rvsimTest.clearLog();
        const flat = win.rvsimTest.runHdlSimulation();
        check('Followed live flat out, the waveform stops at 20 MB and says so', await until(said, 60000));
        await sleep(500);                 // the model closes it at its next edge
        const id = win.eval("window.rvsimTest.hdlActivity.live && window.rvsimTest.hdlActivity.live.id");
        const size = async () => { const b = id && await win.rvNative.vlLiveRead(id, 'dump.vcd', 1); return b ? b.size : -1; };
        const s1 = await size();
        await sleep(1500);
        const s2 = await size();
        win.rvsimTest.toggleRunPause();
        await flat;
        check('…and the model stops writing it (' + s1 + ' bytes, then ' + s2 + ')', s1 > 0 && s2 === s1 && s1 < 100e6);
        win.rvsimTest.setHdlCycles(300000);
      }

      // Pause, paced to a slow clock.
      win.rvsimTest.resetAll();
      win.rvsimTest.setHdlCycles(2000000);
      win.rvsimTest.setClkDivBits(16);                           // 1.53 kHz
      win.rvsimTest.setRunPace('real');
      win.rvsimTest.setHdlLiveWave('live');
      const paced = win.rvsimTest.runHdlSimulation();
      await until(() => /running live/.test(doc.getElementById('statusBar').textContent), 120000);
      await sleep(1500);
      const midVcd = win.rvsimTest.getHdlLastVcd();
      win.rvsimTest.toggleRunPause();
      await paced;
      const pt = win.rvsimTest.getHdlTrace();
      console.log('    paced to 1.53 kHz for about 1.5 s: ' + pt.budget + ' cycles');
      check('Real time paces the model to the clock (' + pt.budget + ' cycles in ~1.5 s at 1.53 kHz)', pt.budget > 1000 && pt.budget < 4000);
      check('Pause ends the run where it was', /paused/i.test(doc.getElementById('statusBar').textContent) || pt.budget < 4000);
      check('The waveform followed the run while it went', !!midVcd && midVcd.length > 0);

      // Without the architectural trace a live run still shows the peripherals as it goes.
      win.rvsimTest.resetAll();
      win.rvsimTest.setHdlDetail('fastest', true);
      win.rvsimTest.setHdlCycles(50000000);
      win.rvsimTest.setRunPace('real');
      // 25 MHz: a clock no machine keeps up with, but one a slow one still
      // reaches a fraction of that shows above ×0.00.
      win.rvsimTest.setClkDivBits(2);
      win.rvsimTest.setDipSwitches(0x0011);
      const noTrace = win.rvsimTest.runHdlSimulation();
      await until(() => /running live/.test(doc.getElementById('statusBar').textContent), 120000);
      // LED[15:9] show PC[8:2], which the live helper reports every 30 ms (@@C).
      const pcLedsV = () => [15, 14, 13, 12, 11, 10, 9].map(b => doc.getElementById('led' + b).classList.contains('on') ? 1 : 0).join('');
      const pcsLive = new Set(), pcLedsOk = [];
      for (let i = 0; i < 26; i++) {
        await sleep(30);
        const v = win.eval("window.rvsimTest.cpu.pc") >>> 0;
        pcsLive.add(v);
        pcLedsOk.push(pcLedsV() === ((v >>> 2) & 0x7F).toString(2).padStart(7, '0'));
      }
      win.rvsimTest.setDipSwitches(0x0022);
      const ledLive = await until(() => win.rvsimTest.getLedState() === 0x22, 5000);
      const statsNt = doc.getElementById('statsBar').textContent;
      win.rvsimTest.toggleRunPause();
      await noTrace;
      check('With Detail Fastest (no trace) a live run still shows a switch change while it runs', ledLive);
      check('…and the PC LEDs follow the run (' + [...pcsLive].map(x => x.toString(16)).join(' ') + ')',
        pcsLive.size >= 2 && pcLedsOk.every(Boolean));
      check('…and its fraction of real time is not stuck at 0 (' + (/×[\d.]+ real time/.exec(statsNt) || ['none'])[0] + ')',
        !/×0\.00 real time/.test(statsNt) && /Cycles: [1-9]/.test(statsNt));
      const ntEnd = win.rvsimTest.getHdlTrace().budget;
      const ntSeen = [];
      const ntWatch = setInterval(() => ntSeen.push(doc.getElementById('statusBar').textContent), 5);
      await win.rvsimTest.runHdlSimulation();
      clearInterval(ntWatch);
      win.rvsimTest.hdlSeek(0);
      check('Without the trace, Run carries on from where it paused (' + ntEnd + ' to ' + win.rvsimTest.getHdlTrace().budget + ')',
        win.rvsimTest.getHdlTrace().budget === ntEnd + 50000000 && win.rvsimTest.getLedState() === 0x22);
      check('…from a checkpoint', ntEnd < 400000 || ntSeen.some(s => /replaying cycles [\d,]+ to /.test(s)));
      win.rvsimTest.setHdlCycles(50000000);
      win.rvsimTest.setHdlDetail('full', true);

      // Paced to a clock it cannot reach, the stats say how far behind it is.
      win.rvsimTest.resetAll();
      win.rvsimTest.setHdlLiveWave('pause');
      win.rvsimTest.setClkDivBits(0);                            // 100 MHz
      win.rvsimTest.setRunPace('real');
      const fast = win.rvsimTest.runHdlSimulation();
      await until(() => /running live/.test(doc.getElementById('statusBar').textContent), 120000);
      await sleep(2000);
      const lagText = doc.getElementById('statsBar').textContent;
      win.rvsimTest.toggleRunPause();
      await fast;
      check('A live run behind its clock shows the fraction of real time (' + (/×[\d.]+ real time/.exec(lagText) || ['none'])[0] + ')',
        /×0\.\d+ real time/.test(lagText));
      win.rvsimTest.resetAll();
      win.rvsimTest.setClkDivBits(16);
      win.rvsimTest.setHdlLiveWave('live');
      const paced2 = win.rvsimTest.runHdlSimulation();
      await sleep(1500);
      win.rvsimTest.toggleRunPause();
      await paced2;

      // Resume, flat out, from where the pause left it.
      win.rvsimTest.setRunPace('max');
      win.rvsimTest.setClkDivBits(5);
      win.rvsimTest.setHdlLiveWave('pause');
      win.rvsimTest.setHdlCycles(50000);
      check('Changing execution settings starts a fresh session', win.rvsimTest.getHdlTrace() === null && win.rvsimTest.cpu.totalCycles === 0);
      await win.rvsimTest.runHdlSimulation();
      const b0 = win.rvsimTest.getHdlTrace().budget;
      await win.rvsimTest.runHdlSimulation();
      const rt = win.rvsimTest.getHdlTrace();
      check('Resume carries on from the end (' + b0 + ' to ' + rt.budget + ')', rt.budget === b0 + 50000);
      const resumedArch = steps2arch(rt);
      const replay2 = await win.rvsimTest.hdlBuildTrace(rt.budget, { quiet: true });
      check('…joined onto the recording exactly as a run from reset', !!replay2 && steps2arch(replay2) === resumedArch);

      // A breakpoint stops a live run.
      win.rvsimTest.resetAll();
      win.rvsimTest.setHdlCycles(1000000);
      const srcLines = win.rvsimTest.editor.value.split('\n');
      const bpLine = srcLines.findIndex(l => /^\s*sw\s+s4/.test(l)) + 1;
      win.rvsimTest.toggleBreakpoint(bpLine);
      await win.rvsimTest.runHdlSimulation();
      const bt = win.rvsimTest.getHdlTrace();
      check('A breakpoint stops a live run on its line (' + bpLine + ')',
        bpLine > 0 && win.rvsimTest.getHdlIndex() < bt.steps.length && win.rvsimTest.sourceLineForPc(bt.steps[win.rvsimTest.getHdlIndex()].pc) === bpLine);
      check('…long before the cycle limit (' + bt.budget + ')', bt.budget < 1000000);
      win.rvsimTest.toggleBreakpoint(bpLine);

      // UART typed while it runs.
      win.rvsimTest.resetAll();
      await win.rvsimTest.loadExample('hello_world');
      win.rvsimTest.setHdlCycles(2000000);
      const ur = win.rvsimTest.runHdlSimulation();
      await until(() => win.rvsimTest.getHdlTrace() && win.rvsimTest.getHdlTrace().steps.length > 5000, 60000);
      doc.getElementById('uartInputMode').value = 'ascii';
      doc.getElementById('uartInputText').value = 'A\\r';
      win.rvsimTest.sendUartInput();
      const termEl = doc.getElementById('uartTerminal');
      // The reply is a couple of hundred thousand cycles of UART at its baud
      // rate, so how long it takes depends on the machine; the run's own
      // cycle limit bounds it.
      let urDone = false;
      ur.then(() => { urDone = true; });
      await until(() => urDone || /Welcome/.test(String(termEl.innerText || termEl.textContent || '')), 120000);
      if (!urDone) win.rvsimTest.toggleRunPause();
      await ur;
      const term = String(termEl.innerText || termEl.textContent || '');
      check('Typing into the UART console reaches the running model (' + JSON.stringify(term.slice(0, 40)) + ')', /Welcome|Hello|A/.test(term) && term.length > 5);
      check('…and the bytes are on the timeline', win.rvsimTest.getHdlTrace().timeline.rx.length >= 2);

      // A long run keeps only the most recent part of its recording.
      win.rvsimTest.resetAll();
      await win.rvsimTest.loadExample('dip_led');
      win.rvsimTest.setDipSwitches(0x00ad);
      win.rvsimTest.setHdlCycles(5000000);
      const t5 = Date.now();
      const longRun = win.rvsimTest.runHdlSimulation();
      await until(() => win.rvsimTest.getHdlTrace() && (win.rvsimTest.getHdlTrace().offset || 0) + win.rvsimTest.getHdlTrace().steps.length > 3000000, 120000);
      win.rvsimTest.setDipSwitches(0x0033);
      await longRun;
      const lg = win.rvsimTest.getHdlTrace();
      console.log('    5,000,000 cycles live in ' + (Date.now() - t5) + ' ms; kept ' + lg.steps.length + ' instructions from ' + (lg.offset || 0));
      check('A run past 2,000,000 cycles does not stop', lg.budget === 5000000);
      check('…and keeps only the most recent part', lg.offset > 0 && lg.steps[lg.steps.length - 1].cyc - lg.steps[0].cyc <= 2500000);
      win.rvsimTest.hdlSeek(lg.steps.length);
      const ledEnd = win.rvsimTest.getLedState();
      const instr = (/Instr:\s*(\d+)/.exec(doc.getElementById('statsBar').innerHTML) || [])[1];
      check('The instruction count still counts from reset (' + instr + ')', +instr === lg.offset + lg.steps.length);
      win.rvsimTest.hdlSeek(0);
      win.rvsimTest.hdlSeek(lg.steps.length);
      check('Seeking back to the start of what is kept and forward again gives the same state (LED 0x' + ledEnd.toString(16) + ')',
        win.rvsimTest.getLedState() === ledEnd && ledEnd === 0x33);
      // An input moved while paused replays from reset but joins on at the change.
      win.rvsimTest.hdlSeek(lg.steps.length - 1000);
      const t6 = Date.now();
      win.rvsimTest.setStatus('');
      win.rvsimTest.setDipSwitches(0x0044);
      await until(() => /re-simulated/.test(doc.getElementById('statusBar').textContent), 60000);
      await sleep(100);
      console.log('    switch moved near the end of a trimmed recording: replayed in ' + (Date.now() - t6) + ' ms');
      const rs = win.rvsimTest.getHdlTrace();
      win.rvsimTest.hdlSeek(rs.steps.length);
      check('…and the recording continues with the new switches (LED 0x' + win.rvsimTest.getLedState().toString(16) + ')', win.rvsimTest.getLedState() === 0x44);
    })();

    console.log('\n[7] Time through the page, Icarus against Verilator (model already built)');
    ic.win.rvsimTest.hdlDiscardTrace();
    p.win.rvsimTest.hdlDiscardTrace();
    for (const vcd of [true, false]) {
      for (const [name, q] of [['Icarus', ic], ['Verilator', p]]) {
        q.win.rvsimTest.setHdlDumpVcd(vcd);
        q.win.rvsimTest.hdlDiscardTrace();
        await q.win.rvsimTest.hdlStartTrace(2000);           // builds or reuses, outside the timing
        q.win.rvsimTest.hdlDiscardTrace();
        const ms0 = Object.assign({}, q.timing.ms);
        const s = Date.now();
        const t = await q.win.rvsimTest.hdlStartTrace(200000);
        const total = Date.now() - s;
        const sim = (q.timing.ms.vvp || 0) - (ms0.vvp || 0);
        console.log('    200,000 cycles, waveform ' + (vcd ? 'on ' : 'off') + ', ' + name.padEnd(9) + ': ' +
          total + ' ms' + (name === 'Icarus' ? ' (simulation ' + sim + ' ms)' : '') + ', ' + t.steps.length + ' instructions');
      }
    }
    check('Timing ran', true);

    console.log('\n[8] Checkpoints');
    const child = require('child_process').spawnSync(process.execPath, [__filename, '--checkpoints', dir, cache],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 64 << 20 });
    process.stdout.write(child.stdout || '');
    const counts = /^checkpoints: (\d+) passed, (\d+) failed$/m.exec(child.stdout || '');
    check('(the checkpoint section ran to the end)', !!counts && child.status === 0);
    if (counts) { passed += +counts[1]; failed += +counts[2]; }

    fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) {
    console.error(e);
    failed++;
  } finally {
    fs.rmSync(cache, { recursive: true, force: true });
  }
  console.log('\n===========================================================');
  console.log('Results: ' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}, 500);
