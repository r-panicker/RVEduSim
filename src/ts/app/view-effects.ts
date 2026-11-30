// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Application composition for cross-view refreshes. No view imports this module.
import { dpOnModeChange, dpOnStateChange, syncDatapathPanelHost, updateDatapathPanelAvailability, updateFloatSteps, updateVizButton } from '../ui/datapath';
import { updateDisassembly } from '../ui/disassembly';
import { updateLocalsView } from '../ui/locals';
import { updateMemoryView, updateMemSubTabs } from '../ui/memory-register-views';
import { hdlRefreshMmioView } from '../ui/mmio-view';
import { initPeripherals, updatePeripherals } from '../ui/peripherals';
import { updateRegisters } from '../ui/registers';
import { resetAll, updateToolbarButtonStates } from '../ui/run-control';
import { syncWaveformPanelHost, updateLocalsPanelAvailability, updateWaveformPanelAvailability } from '../ui/strip-layout';
import { configureViewEffects } from '../ui/view-effects';
import { waveApplyDockSize } from '../ui/waveform';

export function installViewEffects() {
  configureViewEffects({
    syncDatapathPanelHost,
    updateDatapathPanelAvailability,
    updateFloatSteps,
    syncWaveformPanelHost,
    updateLocalsPanelAvailability,
    updateWaveformPanelAvailability,
    updateToolbarButtonStates,
    resetSimulation: resetAll,
    dpOnStateChange,
    updateVizButton,
    dpOnModeChange,
    waveApplyDockSize,
    updateMemoryView,
    registersChanged: () => { updatePeripherals(); updateLocalsView(); dpOnStateChange(); },
    memoryWritten: updatePeripherals,
    refreshMmioView: hdlRefreshMmioView,
    refreshPanel: name => {
      if (name === 'registers') updateRegisters();
      else if (name === 'memory') { updateMemSubTabs(); updateMemoryView(); }
      else if (name === 'peripherals') initPeripherals();
      else if (name === 'disassembly') updateDisassembly();
      else if (name === 'locals') updateLocalsView();
    },
  });
}
