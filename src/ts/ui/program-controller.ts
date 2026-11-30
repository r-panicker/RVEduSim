// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Invalidates execution when the editor source changes.
import { cpu, program, run } from '../machine/state';
import { updateDisassembly } from './disassembly';
import { updateRegisters } from './registers';

import { initializeState } from '../machine/reset';
import { stepHistory } from '../machine/state';
import { cancelCCompilation } from './c-compiler';
import { editor } from './editor-document';
import { editorState } from './editor-state';
import { hideExecMarker } from './execution';
import { updateMemoryView } from './memory-register-views';
import { updateToolbarButtonStates } from './run-control';
import { updateStats } from './stats';

export function resetExecutionForSourceChange() {
  cancelCCompilation();
  if (editorState.lastAssembledCode !== null && editor.value === editorState.lastAssembledCode) {
    return;
  }
  initializeState();
  stepHistory.entries = [];
  stepHistory.writeLog = [];
  stepHistory.pixelLog = [];
  program.assembled = false;
  run.running = false;
  program.machineCode = [];
  run.currentLine = -1;
  cpu.lastExecutedRd = -1;
  updateRegisters();
  updateMemoryView();
  updateDisassembly();
  updateStats();
  hideExecMarker();
  updateToolbarButtonStates();
}
