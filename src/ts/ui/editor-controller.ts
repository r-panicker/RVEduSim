// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Creates the CodeMirror editor and connects its events to application actions.

import { batchViews } from './views.svelte';

import { assemble } from '../asm/assembler';
import { getCVarAtSourceLine } from '../c/locals';
import { BAKED_ASM_EXAMPLE } from '../examples/builtins';
import { layout, program } from '../machine/state';
import { log } from './console';
import { updateDisassembly } from './disassembly';
import { byId } from './dom';
import { saveFile } from './downloads';
import { breakpointGutter, buildEditorExtensions, cLanguage, execLineField, pipeStagesField, riscvAutocomplete, riscvEditorTheme, riscvHighlightStyle, riscvHoverTooltip, riscvLanguage, signatureHelpField } from './editor';
import { editor } from './editor-document';
import { editorState } from './editor-state';
import { toggleBreakpoint } from './execution';
import { focusLocalsVar } from './locals';
import { resetExecutionForSourceChange } from './program-controller';
import { saveSettings } from './settings-store';
import { redrawToolbar, toolbar } from './toolbar-state';

import type { EditorState, Line, SelectionRange } from '@codemirror/state';
import type { BlockInfo, EditorView, ViewUpdate } from '@codemirror/view';
import { closeFindReplace, findView, openFindReplace } from './find-replace';
import { assembleOnly, stepBack, stepOnce, toggleRunPause, updateToolbarButtonStates } from './run-control';

export function initCodeMirrorEditor() {
  if (editorState.cm) return;
  buildEditorExtensions(toggleBreakpoint); // ensure CM6-derived extensions exist before use
  if (!editorState.hintsCompartment) editorState.hintsCompartment = new CM6.Compartment();
  if (!editorState.languageCompartment) {
    editorState.languageCompartment = new CM6.Compartment();
  }
  const container = byId('cmEditorContainer');
  if (!container) return;

  // The very first thing shown, before any explicit example selection -
  // same content loadExample('dip_led') would show, kept as a literal
  // reference to BAKED_ASM_EXAMPLE rather than a second copy of it.
  const initialText = BAKED_ASM_EXAMPLE;

  const startState: EditorState = CM6.EditorState.create({
    doc: initialText,
    extensions: [
      CM6.lineNumbers({
        domEventHandlers: {
          mousedown(view: EditorView, line: BlockInfo) {
            const lineNo: number = view.state.doc.lineAt(line.from).number;
            toggleBreakpoint(lineNo);
            return true;
          }
        }
      }),
      breakpointGutter,
      execLineField,
      pipeStagesField,
      CM6.gutter({ class: 'cm-pipe-gutter', markers: (v: EditorView) => v.state.field(pipeStagesField) }),
      editorState.hintsCompartment.of(editorState.hints ? [signatureHelpField, riscvHoverTooltip] : []),
      CM6.EditorView.domEventHandlers({
        click(event: MouseEvent, view: EditorView) {
          if (editorState.language !== 'c') return false;
          const pos: number | null = view.posAtCoords({ x: event.clientX, y: event.clientY });
          if (pos == null) return false;
          const line: Line = view.state.doc.lineAt(pos);
          const col = pos - line.from;
          const lineText = line.text;
          const commentIdx = lineText.indexOf('//');
          if (commentIdx !== -1 && col >= commentIdx) return false;
          const before = lineText.slice(0, col).match(/(\w+)$/);
          const wordStart = before ? col - before[1].length : col;
          const after = lineText.slice(col).match(/^(\w+)/);
          const wordEnd = after ? col + after[1].length : col;
          if (wordStart === wordEnd) return false;
          const word = lineText.slice(wordStart, wordEnd);
          const varInfo = getCVarAtSourceLine(line.number, word);
          if (!varInfo) return false;
          focusLocalsVar(word);
          return false; // let CM6 still place the cursor normally
        }
      }),
      CM6.highlightActiveLineGutter(),
      CM6.highlightActiveLine(),
      CM6.history(),
      CM6.drawSelection(),
      CM6.dropCursor(),
      CM6.bracketMatching(),
      editorState.languageCompartment.of(editorState.language === 'c' ? cLanguage : riscvLanguage),
      CM6.syntaxHighlighting(riscvHighlightStyle),
      riscvEditorTheme,
      CM6.autocompletion({
        override: [riscvAutocomplete],
        defaultKeymap: true,
        activateOnTyping: true,
        maxRenderedOptions: 40
      }),
      CM6.keymap.of([
        ...CM6.historyKeymap,
        ...CM6.defaultKeymap,
        ...CM6.completionKeymap,
        {
          key: "Tab",
          run: (view: EditorView) => {
            if (CM6.acceptCompletion && CM6.acceptCompletion(view)) return true;
            const { state, dispatch } = view;
            if (state.selection.ranges.every((r: SelectionRange) => r.empty)) {
              dispatch(state.changeByRange((range: SelectionRange) => ({
                changes: { from: range.from, insert: '	' },
                range: CM6.EditorSelection.cursor(range.from + 1)
              })));
              return true;
            }
            return CM6.indentMore(view);
          },
          shift: CM6.indentLess
        },
        {
          key: "Ctrl-Space",
          run: CM6.startCompletion
        },
        {
          key: "Mod-f",
          run: () => { openFindReplace(false); return true; }
        },
        {
          key: "Mod-h",
          run: () => { openFindReplace(true); return true; }
        },
        {
          key: "Escape",
          run: () => {
            if (findView.open) {
              closeFindReplace();
              return true;
            }
            return false;
          }
        },
        {
          key: "F5",
          run: () => { toggleRunPause(); return true; }
        },
        {
          key: "F8",
          run: () => { stepOnce(); return true; }
        },
        {
          key: "Shift-F8",
          run: () => { stepBack(); return true; }
        },
        {
          key: "F9",
          run: (view: EditorView) => {
            const lineNo: number = view.state.doc.lineAt(view.state.selection.main.head).number;
            toggleBreakpoint(lineNo);
            return true;
          }
        },
        {
          key: "Mod-Enter",
          run: () => { assembleOnly(); return true; }
        },
        {
          key: "Mod-s",
          run: () => { saveFile(); return true; }
        }
      ]),
      CM6.EditorView.updateListener.of((update: ViewUpdate) => {
        if (update.docChanged) {
          batchViews(() => {
            updateEditor();
            updateToolbarButtonStates();
          });
        }
      })
    ]
  });

  editorState.cm = new CM6.EditorView({
    state: startState,
    parent: container
  });

  updateEditor();
}

// The editor's help on hovering a word and while typing operands, on or
// off. A setting, so it is saved with the others.
export function setEditorHints(on: boolean) {
  editorState.hints = on;
  toolbar.hints = on;
  redrawToolbar();
  if (editorState.cm && editorState.hintsCompartment) {
    editorState.cm.dispatch({ effects: editorState.hintsCompartment.reconfigure(on ? [signatureHelpField, riscvHoverTooltip] : []) });
  }
  saveSettings();
}

export function updateEditor() {
  resetExecutionForSourceChange();
  const code = editor.value;
  if (code.trim()) {
    try {
      const mc = assemble(code, layout.baseAddress, { language: editorState.language, report: log });
      program.machineCode = mc;
      updateDisassembly();
    } catch (e) { }
  }
}
