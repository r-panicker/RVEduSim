// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Editor/dock splitter geometry and pointer interactions.
import { pageLayout, setDockWidth } from './page-layout';
import { clampGridRowWidths } from './panels';

// The main splitter, between the editor and the dock. The editor keeps a
// usable width however far left it is dragged (LEFT_MIN, with the 6px
// splitter), so the dock never pushes it out of view.
export const LEFT_MIN = 360;

export function clampDockWidth(w: number) {
  return Math.max(220, Math.min(w, Math.max(360, (window.innerWidth || 1200) - LEFT_MIN - 6)));
}

let splitterDragging = false;

export function onMainSplitterDown(e: PointerEvent) {
  splitterDragging = true;
  (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  document.body.style.cursor = 'col-resize';
  document.body.style.userSelect = 'none';
  e.preventDefault();
}

export function onMainSplitterMove(e: PointerEvent) {
  if (!splitterDragging) return;
  const mainRect = (e.currentTarget as Element).parentElement!.getBoundingClientRect();
  setDockWidth(clampDockWidth(mainRect.right - e.clientX));
  // The dock just changed width: re-clamp the 2×2 grid's column widths so
  // a paired row never keeps its old wide widths and overflows it.
  clampGridRowWidths();
}

export function onMainSplitterUp() {
  if (!splitterDragging) return;
  splitterDragging = false;
  document.body.style.cursor = '';
  document.body.style.userSelect = '';
  if (pageLayout.dockW !== null) setDockWidth(clampDockWidth(pageLayout.dockW));
  clampGridRowWidths();
}

// After a window resize a dragged dock is re-clamped, so a very wide dock
// can never starve the editor or overflow the window.
export function initSplitter() {
  window.addEventListener('resize', () => {
    if (pageLayout.dockW !== null) {
      setDockWidth(clampDockWidth(pageLayout.dockW));
      clampGridRowWidths();
    }
  });
}
