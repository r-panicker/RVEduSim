// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Settings view state and linker drafts, without application actions.
import { layout, ui } from '../machine/state';
import { redraw } from './views.svelte';

// --- Settings modal (Compiler, Linker, Simulator) ---
// The Simulation tab shows the active engine's settings only.
// Whether Settings is open, its tab, and whether the Simulation tab shows
// HDL mode's settings rather than the JavaScript model's.
// linker: the Linker tab's fields as typed, applied by Apply & Close.
// regFound: the register file's path as detected in the sources.
export type LinkerField = 'code' | 'codesize' | 'data' | 'datasize' | 'stack' | 'mmio';

export let settingsModel = {
  open: false, tab: 'compiler', hdl: false, wrappers: null as string[] | null,
  linker: { code: '', codesize: '', data: '', datasize: '', stack: '', mmio: '' } as Record<LinkerField, string>,
  regFound: null as string | null,
};

// The loaded files that declare the Wrapper, when there is not exactly one
// (null: nothing to warn about).
export function setWrapperWarning(files: string[] | null) {
  if (JSON.stringify(files) === JSON.stringify(settingsModel.wrappers)) return;
  settingsModel = { ...settingsModel, wrappers: files };
  redraw('settings');
}

export function setSettingsRegFound(path: string | null) {
  if (path === settingsModel.regFound) return;
  settingsModel = { ...settingsModel, regFound: path };
  redraw('settings');
}

export function refreshSimSettingsScope() {
  settingsModel = { ...settingsModel, hdl: ui.engine === 'hdl' };
  redraw('settings');
}

// The Linker tab's fields, from the layout in use.
export function buildMemSegmentsPanel() {
  const hex = (v: number) => '0x' + (v >>> 0).toString(16);
  settingsModel = { ...settingsModel, linker: {
    code: hex(layout.baseAddress), codesize: hex(layout.codeSize), data: hex(layout.dataBase),
    datasize: hex(layout.dataSize), stack: hex(layout.stackBase), mmio: hex(layout.mmioBase),
  } };
  redraw('settings');
}

export function updateSettingsModel(part: Partial<typeof settingsModel>) {
  settingsModel = { ...settingsModel, ...part };
  redraw('settings');
}
