// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

import { viewEffects } from './view-effects';
// Availability and placement of mode-specific panels.
import { ui } from '../machine/state';
import { editorState } from './editor-state';
import { setPageMode } from './page-layout';
import { mobileMode, panelDock, setPanelChipShown, setPanelVisible } from './panels';

// The waveform strip lives at the bottom of the window on desktop, where it
// gets the full width a waveform needs. On mobile that puts it below the
// panels, so reaching it scrolls the toolbar off the screen and the run
// controls with it; there it is a sixth panel instead. Where it is drawn is
// the page's (App.svelte and Panel.svelte); this sets the in-panel styles.
export function syncWaveformPanelHost() {
  setPageMode({ waveInPanel: mobileMode() });
  if (typeof viewEffects.waveApplyDockSize === 'function' && document.body.dataset.booted) viewEffects.waveApplyDockSize();
}

// HDL mode is the only mode that produces waveforms, so the chip follows it
// the way Locals follows C mode.
export function updateWaveformPanelAvailability() {
  const show = mobileMode() && ui.engine === 'hdl';
  setPanelChipShown('waveform', show);
  if (!show && panelDock.waveform && panelDock.waveform.visible) {
    setPanelVisible('waveform', false);
  }
  syncWaveformPanelHost();
}

// Locals only has anything to show in C mode - the chip (and the panel
// itself, if it happened to be open) disappears in ASM mode rather than
// sitting there just to explain that it's not applicable.
export function updateLocalsPanelAvailability() {
  const isC = editorState.language === 'c';
  setPanelChipShown('locals', isC);
  if (!isC && panelDock.locals && panelDock.locals.visible) {
    setPanelVisible('locals', false);
  }
}
