// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// CodeMirror document, selection and undo/redo operations.
import { editorState } from './editor-state';

// Text and selection adapter used by file actions, search and execution controls.
export const editor = {
  get value(): string {
    return editorState.cm ? editorState.cm.state.doc.toString() : '';
  },
  set value(newVal: string) {
    if (!editorState.cm) return;
    const currentVal: string = editorState.cm.state.doc.toString();
    if (currentVal !== newVal) {
      editorState.cm.dispatch({
        changes: { from: 0, to: currentVal.length, insert: newVal }
      });
    }
  },
  get selectionStart(): number {
    return editorState.cm ? editorState.cm.state.selection.main.from : 0;
  },
  set selectionStart(pos: number) {
    if (!editorState.cm) return;
    const to: number = editorState.cm.state.selection.main.to;
    const maxPos: number = editorState.cm.state.doc.length;
    const clampedPos = Math.max(0, Math.min(pos, maxPos));
    editorState.cm.dispatch({
      selection: CM6.EditorSelection.single(clampedPos, Math.max(clampedPos, to))
    });
  },
  get selectionEnd(): number {
    return editorState.cm ? editorState.cm.state.selection.main.to : 0;
  },
  set selectionEnd(pos: number) {
    if (!editorState.cm) return;
    const from: number = editorState.cm.state.selection.main.from;
    const maxPos: number = editorState.cm.state.doc.length;
    const clampedPos = Math.max(0, Math.min(pos, maxPos));
    editorState.cm.dispatch({
      selection: CM6.EditorSelection.single(Math.min(from, clampedPos), clampedPos)
    });
  },
  get scrollTop(): number {
    return editorState.cm ? editorState.cm.scrollDOM.scrollTop : 0;
  },
  set scrollTop(v: number) {
    if (editorState.cm) editorState.cm.scrollDOM.scrollTop = v;
  },
  get scrollLeft(): number {
    return editorState.cm ? editorState.cm.scrollDOM.scrollLeft : 0;
  },
  set scrollLeft(v: number) {
    if (editorState.cm) editorState.cm.scrollDOM.scrollLeft = v;
  },
  focus() {
    if (editorState.cm) editorState.cm.focus();
  },
  setSelectionRange(start: number, end: number) {
    if (!editorState.cm) return;
    const maxPos: number = editorState.cm.state.doc.length;
    const s = Math.max(0, Math.min(start, maxPos));
    const e = Math.max(0, Math.min(end, maxPos));
    editorState.cm.dispatch({
      selection: CM6.EditorSelection.single(s, e),
      effects: CM6.EditorView.scrollIntoView(s, { y: 'center' })
    });
  }
};

// CodeMirror owns the history. Its update listener refreshes toolbar state
// after undo and redo just as it does after a typed edit.
export const editorCommands = {
  get canUndo() { return !!editorState.cm && CM6.undoDepth(editorState.cm.state) > 0; },
  get canRedo() { return !!editorState.cm && CM6.redoDepth(editorState.cm.state) > 0; },
  undo() { return !!editorState.cm && CM6.undo(editorState.cm); },
  redo() { return !!editorState.cm && CM6.redo(editorState.cm); },
};
