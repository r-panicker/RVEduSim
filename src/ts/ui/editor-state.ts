// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

import type { Compartment } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
// The editor's state that other parts of the page read and set: the
// language, the file, the CodeMirror instance, and Find & Replace.

export const editorState = {
  language: 'asm' as 'asm' | 'c',
  fileName: 'basic.asm',            // the default name for Save
  lastAssembledCode: null as string | null,   // the source the program was assembled from
  // Bumped on every loadExample() so a fetch that resolves after a newer
  // choice was made discards its result instead of overwriting the editor.
  exampleLoadToken: 0,
  cm: null as EditorView | null,        // the CodeMirror EditorView
  languageCompartment: null as Compartment | null, // swaps the language mode without rebuilding the editor
  // The help shown on hovering a word (an instruction's format, a register,
  // a label) and while typing an instruction's operands; a setting.
  hints: true,
  hintsCompartment: null as Compartment | null,
  find: {
    matches: [] as { start: number; end: number }[],
    activeIndex: -1,
    caseSensitive: false,
  },
};
