// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Settings actions, draft application and configuration validation.

import { updateSettingsModel } from './settings-state';

import { pipeline } from '../machine/pipeline';
import { run } from '../machine/state';

import { COMPILER_DEFAULT, compilerConfig } from '../c/state';
import { hdlCyclesFor } from '../hdl/engine';
import { HDL_CYCLES_DEFAULT } from '../hdl/state';
import { DEFAULT_BASE, DEFAULT_DATA_BASE } from '../machine/memory-map';
import { PIPE_BP_DEFAULT, PIPE_HAZ_DEFAULT } from '../machine/pipeline';
import { layout, ui, type CycleConfig } from '../machine/state';
import { setStatus } from './console';
import { byId } from './dom';
import { editor } from './editor-document';
import { DEFAULT_WEB_SOURCES, forgetAllExamplesFolders, setWebSources } from './example-sources';
import { invalidateCompiledProgram } from './examples-language';
import { pipeSetMode } from './pipeline-controls';
import { assembleOnly, resetAll } from './run-control';
import { buildMemSegmentsPanel, LinkerField, refreshSimSettingsScope, settingsModel } from './settings-state';
import { saveSettings } from './settings-store';
import { redraw } from './views.svelte';
import { hdlPickCycleBudget, setHdlDetail, setHdlGeneration, setHdlRegPath, setHdlSimulator } from './waveform';

// Cycle configuration
export const CYCLE_FIELD_DEFS: [keyof CycleConfig, string][] = [
  ['basic', 'ALU / Shift / LUI / AUIPC'],
  ['muldiv', 'Multiply / Divide (M-extension)'],
  ['load', 'Load (LW / LH / FLW / FLD)'],
  ['store', 'Store (SW / SH / FSW / FSD)'],
  ['branch', 'Branch (BEQ / BNE …)'],
  ['jump', 'Jumps (JAL / JALR)'],
  ['fp', 'Floating-Point Ops'],
  ['system', 'System (ECALL / EBREAK)']
];

// The Simulation tab's settings for the JavaScript model, set as they are
// changed.
export function setStatementStepping(on: boolean) {
  run.statementStepping = on;
  redraw('settings');
}

export function setMaxInstructions(v: string) {
  const n = parseInt(v, 10);
  run.maxInstructions = n > 0 ? n : 100000000;
  redraw('settings');
}

export function setCycleCount(key: keyof CycleConfig, v: string) {
  const n = parseInt(v, 10);
  run.cycleConfig[key] = n > 0 && n <= 1000 ? n : 1;
  redraw('settings');
}

export function resetCyclesConfig() {
  run.cycleConfig.basic = 1;
  run.cycleConfig.muldiv = 2;
  run.cycleConfig.load = 2;
  run.cycleConfig.store = 2;
  run.cycleConfig.branch = 1;
  run.cycleConfig.jump = 1;
  run.cycleConfig.fp = 4;
  run.cycleConfig.system = 1;
  run.statementStepping = false;
  run.maxInstructions = 100000000;
  pipeline.hazards = Object.assign({}, PIPE_HAZ_DEFAULT);
  pipeline.predictor = Object.assign({}, PIPE_BP_DEFAULT);
  pipeSetMode(false);
  redraw('settings');
  setStatus('Simulator settings reset to defaults', 'success');
}

export function openSettingsModal(initialTab = 'compiler') {
  buildMemSegmentsPanel();
  refreshSimSettingsScope();
  switchSettingsTab(initialTab);
  updateSettingsModel({ open: true });

}

export function closeSettingsModal() {
  updateSettingsModel({ open: false });

}

export function switchSettingsTab(tabName: string) {
  ui.settingsTab = tabName;
  updateSettingsModel({ tab: tabName });

}

export function parseHexAddr(str: string, fallback: number) {
  let v = parseInt(String(str || '').trim(), 16);
  if (isNaN(v) || v < 0) v = fallback;
  return v & ~3; // word align
}

// The stack top follows the data segment while the other fields are typed.
export function setLinkerField(key: LinkerField, value: string) {
  const linker = { ...settingsModel.linker, [key]: value };
  if (key !== 'stack' && key !== 'mmio') {
    const top = (parseHexAddr(linker.data, layout.dataBase) + parseHexAddr(linker.datasize, layout.dataSize)) >>> 0;
    linker.stack = '0x' + top.toString(16);
  }
  updateSettingsModel({ linker });

}

export function applyAndCloseSettings() {
  // Only a changed memory layout needs the program reassembled;
  // reloading otherwise would discard an HDL recording for nothing.
  // Compared unsigned: the word-align mask turns an address at or above
  // 0x80000000 (the MMIO base) negative.
  const f = settingsModel.linker;
  const layoutKey = () => [layout.baseAddress, layout.codeSize, layout.dataBase, layout.dataSize, layout.stackBase, layout.mmioBase]
    .map(v => v >>> 0).join(',');
  const layoutBefore = layoutKey();
  layout.baseAddress = parseHexAddr(f.code, layout.baseAddress);
  layout.codeSize = parseHexAddr(f.codesize, layout.codeSize);
  layout.dataBase = parseHexAddr(f.data, layout.dataBase);
  layout.dataSize = parseHexAddr(f.datasize, layout.dataSize);
  const defaultStack = (layout.dataBase + layout.dataSize) >>> 0;
  layout.stackBase = parseHexAddr(f.stack, defaultStack);
  layout.mmioBase = parseHexAddr(f.mmio, layout.mmioBase);

  const memAddrEl = byId<HTMLInputElement>('memAddr');
  if (memAddrEl) memAddrEl.value = '0x' + (layout.baseAddress >>> 0).toString(16);

  closeSettingsModal();
  if (layoutKey() !== layoutBefore) reloadAfterLayoutChange();
  saveSettings();
  setStatus('Settings updated successfully', 'success');
}

export function resetCurrentSettingsTab() {
  if (ui.settingsTab === 'compiler') {
    const changed = (Object.keys(COMPILER_DEFAULT) as (keyof typeof compilerConfig)[])
      .some(k => compilerConfig[k] !== COMPILER_DEFAULT[k]);
    Object.assign(compilerConfig, COMPILER_DEFAULT);
    redraw('settings');
    if (changed) invalidateCompiledProgram('Compiler settings');
    setStatus('Compiler settings reset to defaults (Clang 20.1, -O0)', 'info');
  } else if (ui.settingsTab === 'examples') {
    setWebSources(DEFAULT_WEB_SOURCES);
    forgetAllExamplesFolders();
    setStatus('Examples come from the built-in and default web sources again', 'info');
  } else if (ui.settingsTab === 'linker') {
    // Only the fields: Apply compares them against the live layout to
    // decide whether to reassemble, so it must still see the old one.
    const hex = (v: number) => '0x' + (v >>> 0).toString(16);
    updateSettingsModel({ linker: {
      code: hex(DEFAULT_BASE), codesize: hex(0x200), data: hex(DEFAULT_DATA_BASE), datasize: hex(0x200),
      stack: hex(DEFAULT_DATA_BASE + 0x200), mmio: hex(0xFFFF0000),
    } });

    setStatus('Linker defaults filled in - Apply to use them', 'info');
  } else if (ui.settingsTab === 'simulator' && ui.engine !== 'hdl') {
    resetCyclesConfig();
  } else if (ui.settingsTab === 'simulator') {
    // Settings only - the loaded sources are the user's work, and Clear
    // files is right there for them.
    Object.assign(hdlCyclesFor, HDL_CYCLES_DEFAULT);
    setHdlGeneration('2005');
    setHdlRegPath('');
    setHdlSimulator('icarus');
    setHdlDetail('full', true);
    hdlPickCycleBudget();
    setStatus('HDL settings reset to defaults (sources kept)', 'info');
  }
  saveSettings();
}

// Reset execution state, then re-assemble and load the program so the memory
// view reflects the current segment addresses.
export function reloadAfterLayoutChange() {
  resetAll();
  if (editor.value.trim()) {
    assembleOnly();
  }
}

// The strip's ⚙: Settings, scrolled to the microarchitecture card.
export function openPipeSettings() {
  openSettingsModal('simulator');
  const card = byId<HTMLSelectElement>('simMicroarch')?.closest('.sim-card');
  if (!card) return;
  let sc = card.parentElement;
  while (sc && sc.scrollHeight <= sc.clientHeight) sc = sc.parentElement;
  if (sc) sc.scrollTop += card.getBoundingClientRect().top - sc.getBoundingClientRect().top - 8;
}
