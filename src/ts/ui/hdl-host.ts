// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Connects HDL services to the application displays and execution controller.
import { setHdlHost } from '../hdl/host';
import { onClockChange } from './clock-controls';
import { log, setStatus } from './console';
import { updateDisassembly } from './disassembly';
import { requiredById } from './dom';
import { refreshDownloadMenu } from './downloads';
import { setSimEngineMode } from './engine-mode';
import { executeOne, highlightCurrentLine, sourceLineForPc } from './execution';
import { updateHdlReadiness } from './hdl-source-controller';
import { updateMemoryView } from './memory-register-views';
import { renderUartTerminal, updateOledCanvas, updatePeripherals } from './peripherals';
import { updateRegisters } from './registers';
import { updateToolbarButtonStates } from './run-control';
import { updateStats } from './stats';
import { batchViews, redraw } from './views.svelte';
import { hdlRefreshRegPathHint, updateWaveView, waveRevealForRun } from './waveform';

export function installHdlHost() {
  setHdlHost({
    setStatus,
    sourceLineForPc,
    updateStats,
    renderUartTerminal,
    updateOledCanvas,
    updatePeripherals,
    updateToolbarButtonStates,
    updateWaveView,
    waveRevealForRun,
    executeOne,
    log,
    onClockChange,
    refreshDownloadMenu,
    updateHdlReadiness,
    updateDisassembly,
    highlightCurrentLine,
    updateMemoryView,
    updateRegisters,
    batchViews,
    setSimEngineMode,
    hdlRefreshRegPathHint,
    settingsChanged: () => redraw('settings'),
    pickFolderFiles: () => requiredById<HTMLInputElement>('hdlFolderInput').click(),
  });
}
