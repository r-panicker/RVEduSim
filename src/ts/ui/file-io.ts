// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Loads source or HDL files selected through browser file inputs.

import { hdlAddFiles } from '../hdl/sources';
import { program, run } from '../machine/state';
import { clearLog, log, setStatus } from './console';
import { updateLineNumbers } from './editor';
import { updateEditor } from './editor-controller';
import { editor } from './editor-document';
import { editorState } from './editor-state';
import { setLanguageMode } from './examples-language';
import { assembleOnly, resetAll, updateToolbarButtonStates } from './run-control';
import { openSettingsModal } from './settings';
import { redrawToolbar, toolbar } from './toolbar-state';

// Load file from file input
export function loadFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files && input.files[0];
  if (!file) return;

  const ext = (file.name.split('.').pop() ?? '').toLowerCase();
  // Verilog is a processor description, not a program: it belongs to the
  // HDL engine's source list, not in the editor.
  if (/^(v|sv|vh|svh)$/.test(ext)) {
    const files = Array.from(input.files ?? []);
    hdlAddFiles(files).then(() => {
      openSettingsModal('simulator');
      setStatus('Loaded ' + files.length + ' Verilog file(s)', 'success');
    });
    input.value = '';
    return;
  }
  if (ext === 'c' || ext === 'h') {
    setLanguageMode('c');
  } else if (ext === 'asm' || ext === 's') {
    setLanguageMode('asm');
  }

  const reader = new FileReader();
  reader.onload = function (e) {
    editorState.fileName = file.name;
    editor.value = reader.result as string;
    editorState.lastAssembledCode = null;
    program.assembled = false;
    editor.scrollTop = 0;
    editor.scrollLeft = 0;
    run.breakpoints.clear();
    resetAll();
    updateEditor();
    updateLineNumbers();
    clearLog();
    if (editorState.language === 'asm') {
      assembleOnly(); // Auto-assemble on load so Run / Step are active immediately
    }
    log(`Loaded file: ${file.name}`, 'success');
    setStatus('File loaded: ' + file.name + (editorState.language === 'asm' && program.assembled ? ' (auto-assembled — ready to Run/Step)' : ''));
    updateToolbarButtonStates();

    // Display loaded filename in example dropdown
    toolbar.userFile = file.name;
    toolbar.exampleKey = 'user_file';
    redrawToolbar();
  };
  reader.onerror = function () {
    log('Error reading file: ' + file.name, 'error');
    setStatus('Error loading file', 'error');
  };
  reader.readAsText(file);

  // Reset the file input so the same file can be loaded again
  input.value = '';
}
