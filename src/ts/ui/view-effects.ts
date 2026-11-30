// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Cross-view refreshes are wired by app/view-effects.ts before mounting the UI.
// Presentation modules depend on this port rather than sibling controllers.
export interface ViewEffects {
  syncDatapathPanelHost: () => void;
  updateDatapathPanelAvailability: () => void;
  updateFloatSteps: () => void;
  syncWaveformPanelHost: () => void;
  updateLocalsPanelAvailability: () => void;
  updateWaveformPanelAvailability: () => void;
  updateToolbarButtonStates: () => void;
  resetSimulation: () => void;
  dpOnStateChange: () => void;
  updateVizButton: () => void;
  dpOnModeChange: () => void;
  waveApplyDockSize: () => void;
  updateMemoryView: () => void;
  refreshPanel: (name: string) => void;
  registersChanged: () => void;
  memoryWritten: () => void;
  refreshMmioView: () => void;
}

const noop = () => {};
export const viewEffects: ViewEffects = {
  syncDatapathPanelHost: noop,
  updateDatapathPanelAvailability: noop,
  updateFloatSteps: noop,
  syncWaveformPanelHost: noop,
  updateLocalsPanelAvailability: noop,
  updateWaveformPanelAvailability: noop,
  updateToolbarButtonStates: noop,
  resetSimulation: noop,
  dpOnStateChange: noop,
  updateVizButton: noop,
  dpOnModeChange: noop,
  waveApplyDockSize: noop,
  updateMemoryView: noop,
  refreshPanel: noop,
  registersChanged: noop,
  memoryWritten: noop,
  refreshMmioView: noop,
};

export function configureViewEffects(effects: ViewEffects) { Object.assign(viewEffects, effects); }
