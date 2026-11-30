// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Application composition and startup order.

import { onEngineLoad } from '../hdl/engine';
import { onLiveLoad } from '../hdl/live';
import { countVisit } from '../ui/about';
import { onCm6LoaderLoad } from '../ui/cm6-loader';
import { initDatapath } from '../ui/datapath';
import { onDisassemblyLoad } from '../ui/disassembly';
import { onEditorLoad } from '../ui/editor';
import { initCodeMirrorEditor } from '../ui/editor-controller';
import { editor } from '../ui/editor-document';
import { initSplitter } from '../ui/editor-layout';
import { editorState } from '../ui/editor-state';
import { hdlInitSources } from '../ui/engine-mode';
import { startExampleSources, updateExampleSelectorOptions } from '../ui/examples-language';
import { installHdlHost } from '../ui/hdl-host';
import { installKeyboardShortcuts } from '../ui/keyboard-shortcuts';
import { onMachineHostLoad } from '../ui/machine-host';
import { mountComponents } from '../ui/mount';
import { initPanelDock } from '../ui/panels';
import { initPeripherals } from '../ui/peripherals';
import { assembleOnly, resetAll, updateToolbarButtonStates } from '../ui/run-control';
import { restoreSettings } from '../ui/settings-store';
import { installViewEffects } from './view-effects';

// Waits for the asynchronous CodeMirror loader, then initializes the
// application. The loader tries local bundles before its CDN fallback.
export function bootSimulator() {
  if (!window.CM6) {
    setTimeout(bootSimulator, 20);
    return;
  }
  updateExampleSelectorOptions();
  // Sets the Peripherals panel's sections to their first fold state and
  // draws it, whether or not its tab is open.
  initPeripherals();
  // Before the first assembly, which the saved memory layout governs.
  restoreSettings();
  startExampleSources();
  initCodeMirrorEditor();
  // Auto-assemble the initial example so Run / Step are active on first load
  if (editorState.language === 'asm' && editor.value.trim()) {
    try { assembleOnly(); } catch (e) { }
  }
  updateToolbarButtonStates();
  hdlInitSources();
  initDatapath();
  countVisit();
  // Panel relayout and strip mount effects may now restore the initialized
  // waveform and datapath views.
  document.body.dataset.booted = '1';
}

let started = false;

export function startApplication() {
  if (started) return;
  started = true;
  installViewEffects();
  installHdlHost();
  mountComponents();
  onCm6LoaderLoad();
  onMachineHostLoad();
  onEditorLoad();
  onDisassemblyLoad();
  initSplitter();
  initPanelDock();
  installKeyboardShortcuts();
  onEngineLoad();
  onLiveLoad();
  window.addEventListener('pageshow', event => {
    if (event.persisted) resetAll();
  });
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootSimulator, { once: true });
  } else {
    bootSimulator();
  }
}
