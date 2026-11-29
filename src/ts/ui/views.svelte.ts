// What tells a Svelte panel to redraw. The state the panels show (machine/
// state.ts, hdl/state.ts, ui/editor-state.ts) is plain objects, read and
// written on every simulated instruction, so it is not made reactive; each
// component re-reads it instead whenever its view's revision changes.

import { flushSync, untrack } from 'svelte';

export const viewRev = $state({
  peripherals: 0,
  disassembly: 0,
  locals: 0,
  registers: 0,
  memory: 0,
  settings: 0,
  credits: 0,
  toolbar: 0,
  waveform: 0,
  datapath: 0,
  find: 0,
  floatSteps: 0,
  dock: 0,
  console: 0,
  page: 0,
  bpFigure: 0,
  immPopover: 0,
  dpPanel: 0,
});

export type ViewName = keyof typeof viewRev;

let batchDepth = 0;
let flushing = false;
let frame: number | null = null;
let microtaskPending = false;
const measurements = new Map<string, () => () => void>();
const afterFlush = new Map<string, () => void>();
const deferred = new Set<ViewName>();

// A public action still returns with fresh DOM. Nested actions only flush
// once; geometry reads wait until Svelte has rendered the final models.
export function batchViews<T>(action: () => T): T {
  batchDepth++;
  try { return action(); }
  finally { if (--batchDepth === 0) flushViews(); }
}

export function flushViews() {
  if (batchDepth || flushing) return;
  if ($effect.tracking()) {
    if (!microtaskPending) {
      microtaskPending = true;
      queueMicrotask(() => { microtaskPending = false; flushViews(); });
    }
    return;
  }
  if (frame !== null) { cancelAnimationFrame(frame); frame = null; }
  flushing = true;
  try {
    do {
      for (const view of deferred) untrack(() => { viewRev[view]++; });
      deferred.clear();
      flushSync();
      // Read every panel's geometry before applying any column writes.
      const reads = [...measurements.values()];
      measurements.clear();
      const writes = reads.map(read => read());
      for (const write of writes) write();
      const callbacks = [...afterFlush.values()];
      afterFlush.clear();
      for (const callback of callbacks) callback();
    } while (measurements.size || afterFlush.size || deferred.size);
    flushSync();
  } finally { flushing = false; }
}

export function afterViewLayout(key: string, measure: () => () => void) {
  measurements.set(key, measure);
  flushViews();
}

export function afterViewFlush(key: string, callback: () => void) {
  afterFlush.set(key, callback);
  flushViews();
}

// Logs update their model immediately but share one render per frame.
// Any synchronous action flush also consumes this pending render.
export function redrawDeferred(view: ViewName) {
  deferred.add(view);
  if (frame === null) frame = requestAnimationFrame(() => { frame = null; flushViews(); });
}

// Redraws the view before returning, so that a caller (and a test) reading
// its elements next sees them up to date. Called from within Svelte's own
// update (a component's effect, as when a strip is mounted), it only marks
// the view: flushing there would re-enter the update, which goes on to
// draw it anyway.
export function redraw(view: ViewName) {
  deferred.delete(view);
  // Untracked, or an effect that redraws would depend on what it changes.
  untrack(() => { viewRev[view]++; });
  if (!$effect.tracking()) flushViews();
}
