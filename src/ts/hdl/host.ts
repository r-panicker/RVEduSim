// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Browser-independent callbacks used by HDL services. The application installs
// its display adapter before loading sources or starting either engine.
export interface HdlHost {
  setStatus: (msg: string | null, type?: string) => void;
  sourceLineForPc: (addr: number) => number;
  updateStats: () => void;
  renderUartTerminal: () => void;
  updateOledCanvas: () => void;
  updatePeripherals: () => void;
  updateToolbarButtonStates: () => void;
  updateWaveView: () => void;
  waveRevealForRun: () => void;
  executeOne: () => void;
  log: (msg: string | null, type?: string) => void;
  onClockChange: (fn: () => void) => void;
  refreshDownloadMenu: () => void;
  updateHdlReadiness: () => void;
  updateDisassembly: () => void;
  highlightCurrentLine: () => void;
  updateMemoryView: () => void;
  updateRegisters: () => void;
  batchViews: <T>(action: () => T) => T;
  setSimEngineMode: (mode: string) => void;
  hdlRefreshRegPathHint: () => void;
  settingsChanged: () => void;
  pickFolderFiles: () => void;
}

const noop = () => {};
export let hdlHost: HdlHost = {
  setStatus: noop,
  sourceLineForPc: () => -1,
  updateStats: noop,
  renderUartTerminal: noop,
  updateOledCanvas: noop,
  updatePeripherals: noop,
  updateToolbarButtonStates: noop,
  updateWaveView: noop,
  waveRevealForRun: noop,
  executeOne: () => { throw new Error('Install an HDL host before cross-checking the functional engine.'); },
  log: noop,
  onClockChange: noop,
  refreshDownloadMenu: noop,
  updateHdlReadiness: noop,
  updateDisassembly: noop,
  highlightCurrentLine: noop,
  updateMemoryView: noop,
  updateRegisters: noop,
  batchViews: action => action(),
  setSimEngineMode: noop,
  hdlRefreshRegPathHint: noop,
  settingsChanged: noop,
  pickFolderFiles: noop,
};

export function setHdlHost(host: HdlHost) { hdlHost = host; }
