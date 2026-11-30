// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Switching between the functional and HDL engines, the console's
// resizable height, and Verilog dropped anywhere on the page.

import { errorMessage } from '../errors';
import { hdlLog, loadHdlEngine } from '../hdl/engine';
import { hdlAddFiles, hdlInitFolder, hdlSourcesChanged } from '../hdl/sources';
import { hdlSources } from '../hdl/state';
import { ui } from '../machine/state';
import { setStatus } from './console';
import { byId } from './dom';
import { updateHdlReadiness } from './hdl-source-controller';
import { setConsoleH, setPageMode } from './page-layout';
import { updateRegisters } from './registers';
import { resetAll, updateToolbarButtonStates } from './run-control';
import { openSettingsModal } from './settings';
import { refreshSimSettingsScope } from './settings-state';
import { updateStats } from './stats';
import { redrawToolbar, toolbar } from './toolbar-state';
import { hdlInitSimulator, hdlSimulatorName, initWaveDock, initWavePicker, updateWaveAvailability } from './waveform';

export function setSimEngineMode(mode: string) {
  const want = (mode === 'hdl') ? 'hdl' : 'js';
  if (want === ui.engine) return;

  ui.engine = want;
  resetAll();
  toolbar.engine = ui.engine === 'hdl' ? 'hdl' : 'js';
  redrawToolbar();
  setPageMode({ hdl: ui.engine === 'hdl' });
  if (ui.engine === 'hdl') {
    // Nothing can happen in HDL mode without the sources, so ask for them
    // straight away rather than waiting for Run to fail.
    if (!hdlSources.files.length) {
      openSettingsModal('simulator');
      setStatus('HDL mode needs your Verilog sources - drop them here to begin', 'info');
    }
    if (hdlSources.files.length) {
      setStatus('HDL mode - Run and Step execute your Verilog through ' + hdlSimulatorName(), 'info');
    }
    loadHdlEngine().catch((e: unknown) => hdlLog(errorMessage(e), 'err'));
  } else {
    setStatus('Functional mode - reset to the start; Run executes the JavaScript model', 'info');
  }
  updateRegisters();
  updateStats();
  updateHdlReadiness();
  updateWaveAvailability();
  refreshSimSettingsScope();
  updateToolbarButtonStates();
}

// ---- Console height --------------------------------------------------
export const CONSOLE_H_KEY = 'rvsim.consoleHeight.v1';
export const CONSOLE_H_DEFAULT = 140;

export function setConsoleHeight(px: number | null, persist: boolean) {
  const h = Math.max(40, Math.min(px ?? 0, Math.round((window.innerHeight || 800) * 0.7)));
  setConsoleH(h);
  if (persist) {
    try { localStorage.setItem(CONSOLE_H_KEY, String(h)); } catch (e) { /* no storage */ }
  }
}

export function initConsoleResizer() {
  let saved: number | null = null;
  try { saved = parseInt(localStorage.getItem(CONSOLE_H_KEY) || '', 10); } catch (e) { saved = null; }
  if (Number.isFinite(saved)) setConsoleHeight(saved, false);
}

// Dragging the bar above the console. The console grows upwards, so a
// drag up is a taller console.
export function onConsoleResizeStart(e: PointerEvent) {
  const bar = e.currentTarget as HTMLElement;
  const el = byId('console');
  if (!el) return;
  const startY = e.clientY, startH = el.getBoundingClientRect().height;
  const move = (ev: PointerEvent) => setConsoleHeight(startH + (startY - ev.clientY), false);
  const up = () => {
    bar.classList.remove('dragging');
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    setConsoleHeight(el.getBoundingClientRect().height, true);
  };
  bar.classList.add('dragging');
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  e.preventDefault();
}

// Verilog dropped anywhere on the page goes to the HDL source list. The
// sources are the one thing HDL mode cannot do without, so getting them in
// should not depend on finding the right drop target first.
export function initGlobalVerilogDrop() {
  document.addEventListener('dragover', e => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
      e.preventDefault();
    }
  });
  document.addEventListener('drop', e => {
    const files = Array.from((e.dataTransfer && e.dataTransfer.files) || [])
      .filter(f => /\.(v|sv|vh|svh)$/i.test(f.name));
    if (!files.length) return;
    e.preventDefault();
    e.stopPropagation();
    if (ui.engine !== 'hdl') setSimEngineMode('hdl');
    hdlAddFiles(files).then(() => {
      setStatus('Loaded ' + files.length + ' Verilog file(s)', 'success');
    });
  });
}

export function hdlInitSources() {
  hdlInitFolder();
  hdlInitSimulator();
  hdlSourcesChanged();
  initConsoleResizer();
  initWaveDock();
  initWavePicker();
  updateWaveAvailability();
  initGlobalVerilogDrop();
}
