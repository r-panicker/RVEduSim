// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

import { BAKED_ASM_EXAMPLE, BAKED_C_EXAMPLE } from '../examples/builtins';
import { updateLocalsPanelAvailability } from './strip-layout';

import { compilerConfig } from '../c/state';
import { hdlSyncReferenceWrapperDepths } from '../hdl/memory-images';
import { layout, run } from '../machine/state';
import { log, setStatus } from './console';
import { editor } from './editor-document';
import { resetAll } from './run-control';
import { buildMemSegmentsPanel } from './settings-state';
import { redraw } from './views.svelte';

import { assembleOnly } from './run-control';
import { saveSettings } from './settings-store';
// Panel tab switching, the Example menu and example loading, ASM/C language
// mode, and the C toolchain settings that invalidate a compiled program.

import { hdlDiscardTrace } from '../hdl/run';
import { initializeState } from '../machine/reset';
import { program, stepHistory } from '../machine/state';
import { cancelCCompilation } from './c-compiler';
import { clearLog } from './console';
import { updateDisassembly } from './disassembly';
import { cLanguage, riscvLanguage } from './editor';
import { editorState } from './editor-state';
import { hideExecMarker } from './execution';
import { updateStats } from './stats';

import { errorMessage } from '../errors';
import { updateLineNumbers } from './editor';
import { updateEditor } from './editor-controller';
import { BUILTIN_EXAMPLES, exampleSourceName, exampleSources, initExampleSources, onExampleSourcesChange, readExampleSource, webSourceName, type ExampleEntry, type ExampleSourceState } from './example-sources';
import { updateMemoryView } from './memory-register-views';
import { mobileMode, panelDock, refreshPanel, setMobileTab, setPanelVisible } from './panels';
import { updatePeripherals } from './peripherals';
import { updateRegisters } from './registers';
import { updateToolbarButtonStates } from './run-control';
import { redrawToolbar, toolbar, type ExampleMenuGroup, type ExampleMenuItem } from './toolbar-state';

// A tab-style entry point for callers that name a panel. Panels are independent,
// and a caller of switchTab() wants the named panel shown, so this makes it
// visible and refreshes it rather than toggling. On mobile (≤800px) the
// tabbed view is active, so it also switches the visible tab.
export function switchTab(tab: string) {
  if (panelDock[tab]) {
    if (mobileMode()) setMobileTab(tab);
    if (!panelDock[tab].visible) setPanelVisible(tab, true);
    else refreshPanel(tab);
  }
}

// The Example menu: one section per source (ui/example-sources.ts), in the
// editor's language, and a last entry that opens their settings. DIP to
// LED is built into the page in both languages (BAKED_ASM_EXAMPLE,
// BAKED_C_EXAMPLE), so the menu always has a program to open.

// Every example the menu offers now.
export function exampleEntries(): ExampleEntry[] {
  return [...BUILTIN_EXAMPLES, ...exampleSources.web.flatMap(s => s.state.entries), ...exampleSources.local.flatMap(s => s.state.entries)];
}
export function findExample(key: string) { return exampleEntries().find(e => e.key === key) ?? null; }
// The memory depths an example declares in its index.txt, if any.
export function exampleDepths(key: string) { return findExample(key)?.depths ?? null; }

export const EXAMPLE_SOURCES_VALUE = '__sources';

function sourceItems(s: ExampleSourceState, lang: 'asm' | 'c'): ExampleMenuItem[] {
  const items = s.entries.filter(e => e.lang === lang).map(e => ({ value: e.key, label: e.label, title: e.desc }));
  if (items.length) return items;
  const note = s.status === 'loading' || s.status === 'idle' ? 'loading…'
    : s.status === 'error' ? 'unavailable: ' + s.error
    : lang === 'c' ? 'no C programs' : 'no assembly programs';
  return [{ value: '', label: note, title: note, disabled: true }];
}

export function updateExampleSelectorOptions() {
  const lang = editorState.language === 'c' ? 'c' : 'asm';
  toolbar.lang = lang;
  // Two sections of the same name would read as one, so a repeated name
  // is numbered.
  const seen = new Map<string, number>();
  const named = (n: string) => { const k = (seen.get(n) || 0) + 1; seen.set(n, k); return k > 1 ? n + ' (' + k + ')' : n; };
  const groups: ExampleMenuGroup[] = [
    { label: named('Built in'), items: sourceItems({ status: 'ok', error: '', entries: BUILTIN_EXAMPLES }, lang) },
    ...exampleSources.web.map(s => ({ label: named(webSourceName(s.url)), items: sourceItems(s.state, lang) })),
    ...exampleSources.local.map(s => ({ label: named(s.folder.name), items: sourceItems(s.state, lang) })),
  ];
  toolbar.examples = groups;
  redrawToolbar();
}
onExampleSourcesChange(updateExampleSelectorOptions);

// Resolves once the web folders have been read the first time; loading an
// example by key waits for them, so a key from an index can be found.
let indexReady: () => void = () => {};
export const exampleIndexReady = new Promise<void>(resolve => { indexReady = resolve; });

// At boot, after the saved settings (the web URL among them) are back.
export function startExampleSources() {
  initExampleSources();
  const poll = () => exampleSources.web.every(s => s.state.status === 'ok' || s.state.status === 'error') ? indexReady() : setTimeout(poll, 20);
  poll();
}

export function setLanguageMode(mode: 'asm' | 'c') {
  if (editorState.language === mode) return;
  editorState.language = mode;
  updateLocalsPanelAvailability();

  toolbar.lang = mode;
  redrawToolbar();

  if (editorState.cm && editorState.languageCompartment) {
    editorState.cm.dispatch({
      effects: editorState.languageCompartment.reconfigure(mode === 'c' ? cLanguage : riscvLanguage)
    });
  }

  updateExampleSelectorOptions();

  if (mode === 'c') {
    loadExample('dip_led_c');
    setStatus('Switched to C Mode. Click ⚙ Compile to build with Godbolt Compiler Explorer.', 'info');
  } else {
    loadExample('dip_led');
    setStatus('Switched to RISC-V Assembly Mode.', 'info');
  }

  updateToolbarButtonStates();
}

// The compiled program is a product of the toolchain settings, so any
// change to them makes what is currently loaded stale. Drop it and make
// the user rebuild rather than leave a program running that no longer
// corresponds to the settings on screen.
export function invalidateCompiledProgram(what: string) {
  cancelCCompilation();
  if ((run.running)) {
    run.running = false;
    if (run.timerId) { clearTimeout(run.timerId); run.timerId = null; }
  }
  hdlDiscardTrace();
  const hadProgram = program.assembled || (program.machineCode && program.machineCode.length);
  program.assembled = false;
  editorState.lastAssembledCode = null;
  program.machineCode = [];
  initializeState();
  stepHistory.entries = [];
  run.currentLine = -1;
  run.finished = false;
  hideExecMarker();
  updateRegisters(); updateMemoryView(); updateDisassembly(); updateStats(); updatePeripherals();
  updateToolbarButtonStates();
  if (hadProgram) {
    log(what + ' changed — the program was cleared. ' +
        (editorState.language === 'c' ? 'Compile' : 'Assemble') + ' again.', 'warn');
    setStatus(what + ' changed — ' +
      (editorState.language === 'c' ? 'compile' : 'assemble') + ' again', 'warn');
  }
}

// A Compiler tab setting. The build on hand was made with the old value,
// so it is dropped. The M extension decides the -march flag.
const COMPILER_LABELS: Record<keyof typeof compilerConfig, string> = {
  compiler: 'Compiler', opt: 'Optimization level', archFlags: 'Architecture flags', useM: 'M extension',
};
export function setCompilerSetting<K extends keyof typeof compilerConfig>(key: K, value: (typeof compilerConfig)[K]) {
  if (compilerConfig[key] === value) return;
  compilerConfig[key] = value;
  if (key === 'useM') compilerConfig.archFlags = (value ? '-march=rv32im' : '-march=rv32i') + ' -mabi=ilp32';
  redraw('settings');
  invalidateCompiledProgram(COMPILER_LABELS[key]);
}

export async function loadExample(name: string) {
  const myToken = ++editorState.exampleLoadToken;
  let source: string;

  if (name === 'dip_led' || name === 'dip_led_c') {
    source = name === 'dip_led' ? BAKED_ASM_EXAMPLE : BAKED_C_EXAMPLE;
  } else {
    if (!findExample(name)) await exampleIndexReady;
    const entry = findExample(name);
    if (!entry) {
      setStatus(`No example '${name}' in the menu`, 'error');
      return;
    }
    const where = exampleSourceName(entry);
    setStatus(`Loading ${entry.label}\u2026`, 'info');
    try {
      source = await readExampleSource(entry);
    } catch (err) {
      if (myToken !== editorState.exampleLoadToken) return; // a newer selection already won
      log(`Could not load ${entry.file} from ${where}: ${errorMessage(err)}.` +
          (entry.source === 'web' && !window.rvNative && location.protocol === 'file:'
            ? ' A page opened as a file cannot fetch the examples beside it; serve it over http://, or use the hosted site. DIP to LED is built in.'
            : ''), 'error');
      setStatus(`Could not load '${entry.label}' \u2014 see the console`, 'error');
      updateToolbarButtonStates();
      return;
    }
  }
  if (myToken !== editorState.exampleLoadToken) return; // a newer selection already won

  const file = (findExample(name)?.file ?? '').split('/').pop();
  editorState.fileName = file || (name + (editorState.language === 'c' ? '.c' : '.asm'));
  toolbar.exampleKey = name;
  toolbar.userFile = null;
  editor.value = source;
  editorState.lastAssembledCode = null;
  program.assembled = false;
  editor.scrollTop = 0;
  editor.scrollLeft = 0;
  run.breakpoints.clear();
  resetAll();
  updateEditor();
  updateLineNumbers();
  clearLog();
  applyExampleMemoryConfig(name); // before assembling: the segment sizes gate it
  saveSettings();
  if (editorState.language === 'asm') {
    assembleOnly(); // Auto-assemble on load so Run / Step are active immediately
  }
  const label = findExample(name)?.label ?? name;
  log(`Example loaded: ${label} (${editorState.fileName})`, 'info');
  setStatus('Example loaded: ' + label + (editorState.language === 'asm' && program.assembled ? ' (auto-assembled — ready to Run/Step)' : ''));
  updateToolbarButtonStates();
}

// An example declares the two memory depths it needs in examples/index.txt.
// The Linker segment sizes follow from them, and the stack pointer the C
// startup shim loads follows from the data size, so selecting an example is
// enough to set up a layout the program actually fits in.
export function applyExampleMemoryConfig(key: string) {
  const d = exampleDepths(key);
  if (!d) return;
  const newCode = Math.pow(2, d.irom) >>> 0;
  const newData = Math.pow(2, d.dmem) >>> 0;
  if (layout.codeSize === newCode && layout.dataSize === newData) return;
  const stackWasDefault = layout.stackBase === ((layout.dataBase + layout.dataSize) >>> 0);
  layout.codeSize = newCode;
  layout.dataSize = newData;
  if (stackWasDefault) layout.stackBase = (layout.dataBase + layout.dataSize) >>> 0;
  buildMemSegmentsPanel();
  hdlSyncReferenceWrapperDepths();
  log('Memory layout for this example: IROM_DEPTH_BITS ' + d.irom + ' (code segment 0x' +
      newCode.toString(16) + '), DMEM_DEPTH_BITS ' + d.dmem + ' (data segment 0x' +
      newData.toString(16) + '), stack top 0x' + (layout.stackBase >>> 0).toString(16) +
      '. Change these in Settings → Linker, and in Wrapper, if you change the program.', 'info');
}
