// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Editor Find/Replace state, selection and replacement actions.

import { log } from './console';
import { byId } from './dom';
import { editor } from './editor-document';
import { editorState } from './editor-state';
import { redraw } from './views.svelte';

// Whether the find bar is open, its match count and its Match case switch
// (FindReplace.svelte).
export let findView = { open: false, count: '0/0', caseOn: false };
function setFindView(part: Partial<typeof findView>) {
  findView = { ...findView, ...part };
  redraw('find');
}

export function openFindReplace(focusReplace = false) {
  setFindView({ open: true });
  const findInput = byId<HTMLInputElement>('findInput');
  const replaceInput = byId<HTMLInputElement>('replaceInput');

  // If text is selected on a single line, prefill find query
  const sel = editor.value.substring(editor.selectionStart, editor.selectionEnd);
  if (sel && !sel.includes('\n') && findInput) {
    findInput.value = sel;
  }

  if (focusReplace && replaceInput) {
    replaceInput.focus();
    replaceInput.select();
  } else if (findInput) {
    findInput.focus();
    findInput.select();
  }
  updateFindMatches();
}

export function closeFindReplace() {
  editorState.find.matches = [];
  editorState.find.activeIndex = -1;
  setFindView({ open: false });
  editor.focus();
}

export function toggleFindCase() {
  editorState.find.caseSensitive = !editorState.find.caseSensitive;
  setFindView({ caseOn: editorState.find.caseSensitive });
  updateFindMatches();
}

export function updateFindMatches() {
  const findInput = byId<HTMLInputElement>('findInput');
  if (!findInput) return;

  const query = findInput.value;
  editorState.find.matches = [];
  editorState.find.activeIndex = -1;

  if (!query) {
    setFindView({ count: '0/0' });
    return;
  }

  const text = editor.value;
  const src = editorState.find.caseSensitive ? text : text.toLowerCase();
  const q = editorState.find.caseSensitive ? query : query.toLowerCase();

  let pos = 0;
  while ((pos = src.indexOf(q, pos)) !== -1) {
    editorState.find.matches.push({ start: pos, end: pos + query.length });
    pos += q.length;
  }

  if (editorState.find.matches.length === 0) {
    setFindView({ count: '0/0' });
    return;
  }

  // Find closest match at or after cursor
  const curPos = editor.selectionStart || 0;
  let bestIdx = 0;
  for (let i = 0; i < editorState.find.matches.length; i++) {
    if (editorState.find.matches[i].start >= curPos) {
      bestIdx = i;
      break;
    }
  }
  editorState.find.activeIndex = bestIdx;
  setFindView({ count: `${editorState.find.activeIndex + 1}/${editorState.find.matches.length}` });
  // DO NOT steal focus from findInput while typing!
  selectFindMatch(editorState.find.activeIndex, false);
}

export function selectFindMatch(idx: number, shouldFocusEditor = false) {
  if (idx < 0 || idx >= editorState.find.matches.length) return;
  editorState.find.activeIndex = idx;
  const m = editorState.find.matches[idx];
  editor.setSelectionRange(m.start, m.end);
  scrollToCursor(editor);
  if (shouldFocusEditor) {
    editor.focus();
  }
  setFindView({ count: `${idx + 1}/${editorState.find.matches.length}` });
}

export function findNext() {
  if (editorState.find.matches.length === 0) {
    updateFindMatches();
    return;
  }
  editorState.find.activeIndex = (editorState.find.activeIndex + 1) % editorState.find.matches.length;
  selectFindMatch(editorState.find.activeIndex, false);
}

export function findPrev() {
  if (editorState.find.matches.length === 0) {
    updateFindMatches();
    return;
  }
  editorState.find.activeIndex = (editorState.find.activeIndex - 1 + editorState.find.matches.length) % editorState.find.matches.length;
  selectFindMatch(editorState.find.activeIndex, false);
}

export function handleFindKey(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault();
    if (e.shiftKey) findPrev();
    else findNext();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    closeFindReplace();
  }
}

export function replaceCurrent() {
  const replaceInput = byId<HTMLInputElement>('replaceInput');
  if (!replaceInput || editorState.find.activeIndex < 0 || editorState.find.activeIndex >= editorState.find.matches.length) return;
  const repVal = replaceInput.value;
  const m = editorState.find.matches[editorState.find.activeIndex];

  const val = editor.value;
  editor.value = val.substring(0, m.start) + repVal + val.substring(m.end);
  editor.selectionStart = m.start;
  editor.selectionEnd = m.start + repVal.length;
  updateFindMatches();
}

export function replaceAll() {
  const findInput = byId<HTMLInputElement>('findInput');
  const replaceInput = byId<HTMLInputElement>('replaceInput');
  if (!findInput || !replaceInput || !findInput.value) return;

  const query = findInput.value;
  const repVal = replaceInput.value;
  const regex = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), editorState.find.caseSensitive ? 'g' : 'gi');

  const original = editor.value;
  const matches = original.match(regex);
  const count = matches ? matches.length : 0;

  if (count > 0) {
    editor.value = original.replace(regex, repVal);
    updateFindMatches();
    log(`Replaced ${count} occurrence${count === 1 ? '' : 's'}.`, 'success');
  } else {
    log('No occurrences found to replace.', 'info');
  }
}

export function scrollToCursor(_ed: typeof editor) {
  if (editorState.cm) {
    const pos: number = editorState.cm.state.selection.main.head;
    editorState.cm.dispatch({
      effects: CM6.EditorView.scrollIntoView(pos, { y: 'center' })
    });
  }
}
