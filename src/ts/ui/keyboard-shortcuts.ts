// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Application keyboard shortcuts and held peripheral input keys.
import { pipeline } from '../machine/pipeline';
import { ui } from '../machine/state';
import { bpFigureOpen, closeBpFigure, closeCreditsModal, creditsModel } from './about';
import { dpBlocker, dpModel, dpNext, dpPrev, vizShown } from './datapath';
import { targetEl } from './dom';
import { saveFile } from './downloads';
import { editorState } from './editor-state';
import { editorCursorLine, toggleBreakpoint } from './execution';
import { closeFindReplace, findView, openFindReplace } from './find-replace';
import { bumpAccelAxis, pbSetState } from './peripherals';
import { assembleOnly, stepBack, stepOnce, toggleRunPause } from './run-control';
import { closeSettingsModal } from './settings';
import { settingsModel } from './settings-state';

// Accelerometer axis keys currently held (X/Y/Z/T) - see the keydown
// handler below.
export let heldAxisKeys = new Set();

export const PB_KEYS: Record<string, number> = { j: 2, k: 1, l: 0 };

// Run once the page has loaded every module (main.ts), in page order.
export function installKeyboardShortcuts() {
  // Keyboard shortcuts for the editor and the simulator.
  document.addEventListener('keydown', (e) => {
    // Find/Replace shortcuts
    if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
      e.preventDefault();
      openFindReplace(false);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'h') {
      e.preventDefault();
      openFindReplace(true);
      return;
    }
    if (e.key === 'Escape') {
      if (findView.open) {
        e.preventDefault();
        closeFindReplace();
        return;
      }
      if (bpFigureOpen) {
        e.preventDefault();
        closeBpFigure();
        return;
      }
      if (creditsModel.open) {
        e.preventDefault();
        closeCreditsModal();
        return;
      }
      if (settingsModel.open) {
        e.preventDefault();
        closeSettingsModal();
        return;
      }
    }

    // If a form field other than the code editor is focused (UART console input,
    // memory address box, find/replace fields, etc.), don't let the global
    // simulator shortcuts (F5/F8/F9/Ctrl+Enter/Ctrl+S) fire while typing.
    const t = targetEl(e);
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) {
      return;
    }

    // One meaning per key, outside the editor (where they edit):
    //   ← →            Back and Step (phases, with the single-cycle datapath shown)
    //   J K L (held)   push buttons L, C, R, pressed while held
    //   X/Y/Z/T + , .  that accelerometer axis down or up by 5
    const inEditor = !!(t && editorState.cm && editorState.cm.contentDOM && editorState.cm.contentDOM.contains(t));
    if (!inEditor && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const lower = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const nudge = { ',': -5, '<': -5, '.': 5, '>': 5 }[e.key];
      if (['x', 'y', 'z', 't'].includes(lower)) heldAxisKeys.add(lower);
      if (nudge && heldAxisKeys.size) {
        e.preventDefault();
        const delta = nudge;
        heldAxisKeys.forEach(axis => bumpAccelAxis(axis, delta));
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        // With the single-cycle datapath on screen, the arrows walk its
        // phases, as its ▶ and ◀ do.
        const phases = !pipeline.on && ui.engine !== 'hdl' && dpModel && vizShown() && !dpBlocker();
        if (e.key === 'ArrowRight') phases ? dpNext() : stepOnce();
        else phases ? dpPrev() : stepBack();
        return;
      }
      const pbKey = PB_KEYS[lower];
      if (pbKey !== undefined) {
        e.preventDefault();
        pbSetState(pbKey, true);
        return;
      }
    }

    // Simulator Global Action Shortcuts
    if (e.key === 'F5') { e.preventDefault(); toggleRunPause(); }
    else if (e.key === 'F8' && e.shiftKey) { e.preventDefault(); stepBack(); }
    else if (e.key === 'F8') { e.preventDefault(); stepOnce(); }
    else if (e.key === 'F9') { e.preventDefault(); toggleBreakpoint(editorCursorLine()); }
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); assembleOnly(); }
    else if (e.key === 's' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveFile(); }
  });
  // Releases whichever push-button key was held, and un-arms any released
  // accelerometer axis key. Not gated on focus like the keydown handler:
  // a key released after focus moved away (Tab mid-press) must still let
  // go of the button or axis.
  document.addEventListener('keyup', (e) => {
    const lower = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const pbKey = PB_KEYS[lower];
    if (pbKey !== undefined) pbSetState(pbKey, false);
    if (['x', 'y', 'z', 't'].includes(lower)) heldAxisKeys.delete(lower);
  });
  // If the window loses focus while a key is held down (alt-tab, clicking
  // into another app), no keyup ever arrives: release all three rather
  // than leave a button stuck pressed.
  window.addEventListener('blur', () => {
    pbSetState(0, false);
    pbSetState(1, false);
    pbSetState(2, false);
    heldAxisKeys.clear();
  });
}
