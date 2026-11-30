// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Panel docking, floating and mobile layouts, splitters, column sizing and filters.

import { viewEffects } from './view-effects';

import { pageLayout, setDockWidth } from './page-layout';
import { afterViewLayout, redraw } from './views.svelte';

import { byId, targetEl } from './dom';
export const PANEL_DOCK_KEY = 'rvsim.panelDock.v1';
export const PANEL_DEFS = [
  { name: 'registers', label: 'Registers' },
  { name: 'memory', label: 'Memory' },
  { name: 'peripherals', label: 'Peripherals' },
  { name: 'disassembly', label: 'Disassembly' },
  { name: 'locals', label: 'Locals' },
  { name: 'waveform', label: 'Waveforms', mobileOnly: true },
  { name: 'datapath', label: 'Datapath', mobileOnly: true },
];
// Width (px) of the right-side dock while the 2×2 grid is active. When the
// user collapses back to ≤2 docked panels, the previously saved width
// (from the main splitter drag) is restored.
export const DOCK_TWO_COL_WIDTH_PCT = 0.5;
// Minimum width of a docked panel column in the 2×2 grid. Column bases are
// `0 1 Npx` (shrinkable), and the row-fit clamps below guarantee a pair of
// persisted widths + the 6px splitter never overflow the dock — the drag
// floor, the splitter-drag floor, and the persisted-state clamp all use it.
export const MIN_COL_W = 90;
// Where each panel is: shown or not, docked or floating, its floating
// rectangle and its docked sizes; order is the dock's order. Saved as is.
export interface PanelState { visible: boolean; floating: boolean; x: number; y: number; w: number; h: number; basis: number; wbasis: number }
export type PanelDock = { order: string[] } & { [name: string]: PanelState };
// The defaults until initPanelDock() reads the saved layout.
export let panelDock: PanelDock = panelDockDefaults();
// The two rows' heights in the 2×2 grid, once the row splitter has set them.
export let dockRowHeights: number[] | null = null;
// A floating panel being dragged: where the pointer and the panel started.
export let floatDrag: { name: string; startX: number; startY: number; origX: number; origY: number } | null = null;
export let dockSavedWidth: number | null = null;
// In the tabbed mobile view (≤800px) exactly one panel is shown at a time;
// `mobileTab` tracks which one. It is ephemeral — it never changes the
// persisted desktop panel visibility/layout.
export let mobileTab: string | null = null;

export function panelDockDefaults(): PanelDock {
  // Per-panel seeds. Anything in PANEL_DEFS without an entry here still
  // gets a default below, so adding a panel can never leave the dock
  // holding an undefined state object.
  const seeds: Record<string, Partial<PanelState>> = {
    registers: { visible: true, x: 90, y: 90, w: 460, h: 360 },
    memory: { x: 130, y: 120, w: 540, h: 400 },
    peripherals: { x: 170, y: 150, w: 560, h: 440 },
    disassembly: { x: 210, y: 180, w: 580, h: 400 },
    locals: { x: 250, y: 210, w: 480, h: 360 },
  };
  const def = { order: PANEL_DEFS.map(p => p.name) } as PanelDock;
  PANEL_DEFS.forEach(({ name }, i) => {
    const seed = seeds[name] || {};
    def[name] = {
      visible: seed.visible === true,
      floating: false,
      x: seed.x !== undefined ? seed.x : 90 + i * 40,
      y: seed.y !== undefined ? seed.y : 90 + i * 30,
      w: seed.w !== undefined ? seed.w : 520,
      h: seed.h !== undefined ? seed.h : 400,
      basis: 0,
      wbasis: 0
    };
  });
  return def;
}

export function loadPanelDock() {
  const def = panelDockDefaults();
  let saved: Record<string, unknown> | null = null;
  try { saved = JSON.parse(localStorage.getItem(PANEL_DOCK_KEY) || 'null'); } catch (e) { saved = null; }
  if (!saved || typeof saved !== 'object') return def;
  dockRowHeights = Array.isArray(saved.rowHeights) && saved.rowHeights.every((h: unknown) => typeof h === 'number') ? saved.rowHeights as number[] : null;
  PANEL_DEFS.forEach(({ name }) => {
    if (saved[name] && typeof saved[name] === 'object') def[name] = Object.assign(def[name], saved[name]);
  });
  if (Array.isArray(saved.order) && saved.order.length) {
    // Keep the user's ordering for the panels it names, then append any
    // panel it does not know about (a layout saved before that panel
    // existed).
    const known = (saved.order as unknown[]).filter((n): n is string => PANEL_DEFS.some(p => p.name === n));
    const missing = PANEL_DEFS.map(p => p.name).filter(n => !known.includes(n));
    if (known.length) def.order = known.concat(missing);
  }
  return def;
}

export function savePanelDock() {
  const saved = dockRowHeights ? Object.assign({}, panelDock, { rowHeights: dockRowHeights }) : panelDock;
  try { localStorage.setItem(PANEL_DOCK_KEY, JSON.stringify(saved)); } catch (e) { /* storage unavailable */ }
}

// True when the 2×2 grid is active (more than two docked panels on a wide
// enough viewport). On ≤800px the mobile tabbed view takes over.
export function dockUsesTwoColumns() {
  if ((window.innerWidth || 1200) <= 800) return false;
  const docked = panelDock.order.filter(n => panelDock[n].visible && !panelDock[n].floating);
  return docked.length > 2;
}

export function mobileMode() {
  return (window.innerWidth || 1200) <= 800;
}

// Pick a sensible default active tab for the mobile tabbed view: the first
// visible panel in dock order, falling back to the last used mobile tab if
// it is still visible, then to 'registers'.
export function ensureMobileTab() {
  if (mobileTab && panelDock[mobileTab] && panelDock[mobileTab].visible) return;
  const first = panelDock.order.find(n => panelDock[n] && panelDock[n].visible);
  mobileTab = first || 'registers';
}

// Mobile chip clicks switch the single visible tab, mutually exclusive,
// without touching the persisted desktop panel visibility.
export function setMobileTab(name: string | null) {
  if (!name || !panelDock[name]) return;
  mobileTab = name;
  applyPanelDock();
  refreshPanel(name);
  viewEffects.updateFloatSteps();
}

export function currentDockWidth() {
  const rp = document.querySelector<HTMLElement>('.right-panel');
  if (!rp) return 0;
  const rectW = rp.getBoundingClientRect().width;
  if (rectW > 0) return rectW;
  // jsdom (and layouts where getBoundingClientRect is stubbed) returns 0 for
  // the rendered width; fall back to the width it was given so
  // `updateDockWidthForGrid` still computes a sensible target instead of
  // collapsing the dock.
  return pageLayout.dockW ?? 0;
}

// When the 2×2 grid is active the dock expands to half of the window
// width; otherwise it returns to the user's manually chosen width.
// The target is applied as an absolute width, never as a grow-only
// `Math.max(current, target)`: a grow-only clamp would make the panels
// area jump left, leaving blank space on the right, whenever a relayout
// follows a main-splitter drag narrower than 50%.
export function updateDockWidthForGrid() {
  if (dockUsesTwoColumns()) {
    const target = Math.round((window.innerWidth || 1200) * DOCK_TWO_COL_WIDTH_PCT);
    if (dockSavedWidth === null) dockSavedWidth = currentDockWidth();
    setDockWidth(Math.max(target, 220));
  } else if (dockSavedWidth !== null) {
    setDockWidth(Math.max(220, dockSavedWidth));
    dockSavedWidth = null;
  }
}

// Row-fit clamp for the 2×2 grid: if a paired row's persisted column bases
// (+ the 6px splitter) exceed the dock's available width, scale them down
// proportionally so the row never overflows. Only shrink on overflow — a
// lone row-2 panel is never affected (it always uses `1 1 0`). Shared by
// `applyPanelDock()` and the live main-splitter drag, both of which need to
// re-clamp persisted widths against the current (possibly narrower) dock.
// The clamp reads only the rendered clientWidth, which is 0 while the dock
// has no layout (not yet laid out, or under jsdom); the clamp is then
// skipped and the persisted widths are kept as they are. Once the dock is
// laid out, a main-splitter drag that narrows it re-clamps the persisted
// pair to fit, leaving no blank space on the right.
export function clampGridRowWidths() {
  if (!dockUsesTwoColumns()) return;
  if (mobileMode()) return;
  const rp = document.querySelector<HTMLElement>('.right-panel');
  if (!rp) return;
  const availW = rp.clientWidth;
  if (!(availW > 0)) return;
  const dockedNames = panelDock.order.filter(n => panelDock[n].visible && !panelDock[n].floating);
  const mid = Math.ceil(dockedNames.length / 2);
  const row1 = dockedNames.slice(0, mid);
  const row2 = dockedNames.slice(mid);
  let changed = false;
  [row1, row2].forEach((rowNames) => {
    if (rowNames.length < 2) return; // single panel row — full width
    let total = 0;
    rowNames.forEach(n => { total += (panelDock[n].wbasis || 0); });
    if (total <= 0 || total + 6 <= availW) return;
    // Scale the pair down to fit the dock while keeping each column at
    // least MIN_COL_W: give each its minimum, then split the remaining
    // space in the persisted ratio. (A plain proportional scale with a
    // per-column floor can still overflow — e.g. one column pinned at
    // its floor plus a large other column would exceed the dock.)
    const extra = Math.max(0, availW - 6 - 2 * MIN_COL_W);
    const r1 = rowNames[0], r2 = rowNames[1];
    const b1 = panelDock[r1].wbasis || 0;
    panelDock[r1].wbasis = MIN_COL_W + Math.round((b1 / total) * extra);
    panelDock[r2].wbasis = availW - 6 - panelDock[r1].wbasis; // exact fit
    changed = true;
  });
  // Runs on every pointermove of a splitter drag; most of those fit.
  if (changed) savePanelDock();
}

/* ============================================================
   Intra-panel column layout & resize separators
   (Registers / Memory / Disassembly — Peripherals is untouched)

   Every column has a width in px. Columns marked `grow: 0` (#, Name,
   Addr, Machine code, Hex) hold their content-sized `fit` width and
   never scale up just because the panel got wider; columns with a
   `grow` weight (the Value pair, Native + Source, ASCII) share out
   whatever surplus the panel has beyond that. So widening the dock
   gives the space to the text columns, and the short fixed-length
   data never gets stretched or wrapped for no reason.

   When the panel is NARROWER than the sum of every column's minimum,
   nothing is crushed: the widths stay at their minimums and the panel
   scrolls horizontally instead. That is what keeps the wrapping off
   any single column — the text columns take up the slack first (they
   have the largest span between `min` and `fit`), and past that point
   the whole row scrolls rather than one column collapsing.

   Dragging a separator behaves like a spreadsheet: the first movement
   pins every column at its current rendered width, then only the
   dragged column's width changes — so everything to its right keeps
   its width and simply shifts along. Double-click any separator to
   unpin the whole panel and go back to the automatic layout.
   Pinned widths persist per panel under `rvsim.panelColW.<panel>`.
   ============================================================ */
// A resizable column: its key, narrowest width, natural width, and its share
// of any spare width.
export interface PanelCol { key: string; min: number; fit: number; grow: number }
export const PANEL_COLS: Record<string, PanelCol[]> = {
  registers: [
    { key: 'id',   min: 34,  fit: 44,  grow: 0 },
    { key: 'name', min: 46,  fit: 92,  grow: 0 },
    { key: 'hex',  min: 92,  fit: 124, grow: 0 },
    { key: 'dec',  min: 80,  fit: 96,  grow: 1 },
  ],
  memory: [
    { key: 'addr',  min: 92,  fit: 106, grow: 0 },
    { key: 'hex',   min: 108, fit: 140, grow: 0 },
    // `fit` here is set by "CONTENT (DEC)" plus its sign-toggle switch
    // (the longer combination, wider than "CONTENT (ASCII)" alone),
    // so the whole header sits on one line at the panel's natural width
    // instead of wrapping the toggle onto a row of its own.
    { key: 'ascii', min: 88,  fit: 145, grow: 1 },
  ],
  disassembly: [
    { key: 'addr',   min: 84,  fit: 94,  grow: 0 },
    { key: 'mc',     min: 96,  fit: 116, grow: 0 },
    { key: 'native', min: 128, fit: 200, grow: 1 },
    { key: 'source', min: 128, fit: 200, grow: 1 },
  ],
  locals: [
    { key: 'name', min: 60,  fit: 92,  grow: 0 },
    { key: 'addr', min: 92,  fit: 106, grow: 0 },
    { key: 'hex',  min: 92,  fit: 124, grow: 0 },
    { key: 'dec',  min: 80,  fit: 96,  grow: 1 },
  ],
};

export function panelColWidthKey(panel: string) { return 'rvsim.panelColW.' + panel; }
export const panelColWidthCache: Record<string, Record<string, number>> = {};
// Pinned (user-dragged) widths for a panel, keyed by column. A column
// absent from this map is laid out automatically.
export function panelColWidths(panel: string) {
  if (!panelColWidthCache[panel]) {
    let out = {};
    try {
      const raw = localStorage.getItem(panelColWidthKey(panel));
      const o: unknown = raw ? JSON.parse(raw) : null;
      if (o && typeof o === 'object') out = o as Record<string, number>;
    } catch (e) { /* corrupt storage → automatic layout */ }
    panelColWidthCache[panel] = out;
  }
  return panelColWidthCache[panel];
}
export function savePanelColWidths(panel: string) {
  try { localStorage.setItem(panelColWidthKey(panel), JSON.stringify(panelColWidths(panel))); }
  catch (e) { /* storage unavailable */ }
}

export function panelBodyEl(panel: string) {
  const el = panelEl(panel);
  return el ? (el.querySelector<HTMLElement>(':scope > .panel-body') || el) : null;
}
// Usable width inside the panel: clientWidth includes padding (and
// already excludes any vertical scrollbar), so take the padding off.
export function panelContentWidth(panel: string) {
  const body = panelBodyEl(panel);
  if (!body || !body.clientWidth) return 0;
  let padL = 0, padR = 0;
  try {
    const cs = getComputedStyle(body);
    padL = parseFloat(cs.paddingLeft) || 0;
    padR = parseFloat(cs.paddingRight) || 0;
  } catch (e) { /* no layout (headless) */ }
  return Math.max(0, body.clientWidth - padL - padR);
}

// The Memory Hex column can never be narrower than the hex data itself,
// otherwise the header separator slides over bytes that are still being
// drawn. `.mem-hex-block` carries `min-width: max-content`, so measure
// that natural width and clamp the drag to it. Cached until the mode,
// viewport or fonts change, rather than reflowing on every instruction.
export let memHexNaturalW = 0;
let memHexNaturalMode = '';
export function invalidateMemHexNatural() { memHexNaturalMode = ''; }
export function measureMemHexNatural() {
  const blk = document.querySelector<HTMLElement>('#memView .mem-hex-block');
  if (!blk) return memHexNaturalW;
  const mode = blk.querySelector('.word-cell') ? 'word' : 'bytes';
  if (mode === memHexNaturalMode && memHexNaturalW > 0) return memHexNaturalW;
  const prev = blk.style.width;
  blk.style.width = 'max-content';
  const w = Math.ceil(blk.getBoundingClientRect().width);
  blk.style.width = prev;
  if (w > 0) { memHexNaturalW = w; memHexNaturalMode = mode; }
  return memHexNaturalW;
}

export function columnFloor(panel: string, key: string) {
  const c = PANEL_COLS[panel].find(x => x.key === key);
  let floor = c ? c.min : 40;
  if (panel === 'memory' && key === 'hex' && memHexNaturalW > 0) {
    floor = Math.max(floor, memHexNaturalW);
  }
  return floor;
}

// Resolve every column to a px width for the panel's current size.
export function computedColWidths(panel: string) {
  const cols = PANEL_COLS[panel];
  const pinned = panelColWidths(panel);
  const isPinned = (c: { key: string }) => Number.isFinite(Number(pinned[c.key]));
  const w = cols.map((c) => isPinned(c)
    ? Math.max(columnFloor(panel, c.key), Number(pinned[c.key]))
    : c.fit);
  const total = w.reduce((a, b) => a + b, 0);
  const avail = panelContentWidth(panel);
  // Surplus goes only to the unpinned grow columns; a pinned column
  // keeps exactly the width it was dragged to.
  const growTotal = cols.reduce((s, c) => s + (isPinned(c) ? 0 : c.grow), 0);
  if (avail > total && growTotal > 0) {
    const extra = avail - total;
    cols.forEach((c, i) => { if (!isPinned(c) && c.grow) w[i] += extra * c.grow / growTotal; });
  }
  return w.map((x: number) => Math.round(x));
}

// Push the computed widths into the DOM. The tables carry a <colgroup>
// (one <col> per column) and the Memory panel a set of custom
// properties; both also get a min-width equal to the column total, so a
// panel too narrow to hold them scrolls instead of crushing a column.
export function applyPanelColLayout(panel: string) {
  afterViewLayout('columns:' + panel, () => measurePanelColLayout(panel));
}

function measurePanelColLayout(panel: string): () => void {
  if (panel === 'memory') measureMemHexNatural();
  const w = computedColWidths(panel);
  const total = w.reduce((a, b) => a + b, 0);
  if (panel === 'memory') {
    const elements = [byId('memView'), byId('memColHeader')];
    return () => elements.forEach(el => {
      if (!el) return;
      el.style.setProperty('--mem-addr-w', w[0] + 'px');
      el.style.setProperty('--mem-hex-w', w[1] + 'px');
      el.style.setProperty('--mem-ascii-w', w[2] + 'px');
      el.style.minWidth = total + 'px';
    });
  }
  const tbl = (panel === 'registers')
    ? byId<HTMLTableElement>('regTable')
    : document.querySelector<HTMLElement>('#disassemblyDisplay .code-list');
  if (!tbl) return () => {};
  const colEls = tbl.querySelectorAll<HTMLElement>('colgroup > col');
  if (colEls.length !== w.length) return () => {};
  return () => {
    colEls.forEach((c, i) => { c.style.width = w[i] + 'px'; });
    tbl.style.minWidth = total + 'px';
  };
}

export function resetPanelColWidths(panel: string) {
  panelColWidthCache[panel] = {};
  savePanelColWidths(panel);
  applyPanelColLayout(panel);
}

// One delegated pointer-drag handler for every `.col-resizer` across all
// three panels. The Registers and Memory handles are static markup; the
// Disassembly ones are rebuilt on every render — delegating on `document`
// means nothing needs re-wiring after a rebuild. initPanelDock() can run
// more than once (crossing the mobile/desktop breakpoint), so the
// listeners are attached only the first time.
export let panelColResizersAttached = false;
export function initPanelColResizers() {
  if (!panelColResizersAttached) {
    panelColResizersAttached = true;
    const remeasure = () => { invalidateMemHexNatural(); applyPanelColLayout('memory'); };
    window.addEventListener('resize', remeasure);
    document.fonts?.addEventListener('loadingdone', remeasure);
    let drag: { pinnedAll: boolean; panel: string; key: string; startW: number; startX: number; handle: HTMLElement; idx: number } | null = null;
    document.addEventListener('pointerdown', (e) => {
      const handle = targetEl(e)?.closest<HTMLElement>('.col-resizer');
      if (!handle) return;
      const panel = handle.dataset.panel, key = handle.dataset.col;
      if (!panel || !PANEL_COLS[panel] || !key) return;
      e.preventDefault();
      const idx = PANEL_COLS[panel].findIndex(c => c.key === key);
      drag = {
        handle, panel, key, idx,
        startX: e.clientX,
        startW: computedColWidths(panel)[idx],
        pinnedAll: false,
      };
      handle.classList.add('dragging');
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      try { handle.setPointerCapture(e.pointerId); } catch (err) { /* unsupported */ }
    });
    document.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (!drag.pinnedAll) {
        // First movement of this drag: freeze every column at the width
        // it is rendered at right now. From here on only the dragged
        // column changes, so the ones to its right hold their width and
        // shift along with it rather than being re-flowed underneath.
        // (Done on first move, not on pointerdown, so a plain click —
        // or a double-click to reset — never pins anything.)
        drag.pinnedAll = true;
        const widths = computedColWidths(drag.panel);
        const pinned = panelColWidths(drag.panel);
        PANEL_COLS[drag.panel].forEach((c, i) => { pinned[c.key] = widths[i]; });
      }
      const pinned = panelColWidths(drag.panel);
      pinned[drag.key] = Math.max(columnFloor(drag.panel, drag.key), Math.round(drag.startW + (e.clientX - drag.startX)));
      applyPanelColLayout(drag.panel);
    });
    const stopDrag = () => {
      if (!drag) return;
      drag.handle.classList.remove('dragging');
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      if (drag.pinnedAll) savePanelColWidths(drag.panel);
      drag = null;
    };
    document.addEventListener('pointerup', stopDrag);
    document.addEventListener('pointercancel', stopDrag);
    document.addEventListener('dblclick', (e) => {
      const handle = targetEl(e)?.closest<HTMLElement>('.col-resizer');
      if (!handle) return;
      const panel = handle.dataset.panel;
      if (panel && PANEL_COLS[panel]) resetPanelColWidths(panel);
    });

    // Re-flow the columns whenever a panel is resized (dock splitter,
    // window resize, floating-panel resize), so the grow columns keep
    // absorbing the surplus. Guarded on the measured width so the
    // observer cannot retrigger itself off its own writes.
    if (typeof ResizeObserver !== 'undefined') {
      const lastW: Record<string, number> = {};
      const ro = new ResizeObserver((entries) => {
        entries.forEach(entry => {
          const panel = (entry.target as HTMLElement).dataset.colPanel;
          if (!panel) return;
          const w = panelContentWidth(panel);
          if (lastW[panel] === w) return;
          lastW[panel] = w;
          applyPanelColLayout(panel);
        });
      });
      Object.keys(PANEL_COLS).forEach(panel => {
        const body = panelBodyEl(panel);
        if (!body || body.dataset.colPanel) return;
        body.dataset.colPanel = panel;
        ro.observe(body);
      });
    }
  }
  Object.keys(PANEL_COLS).forEach(applyPanelColLayout);
}

export function panelEl(name: string) { return document.getElementById('tab-' + name); }

export function isPanelVisible(name: string) {
  return !!(panelDock[name] && panelDock[name].visible);
}

export function refreshPanel(name: string) {
  try {
    viewEffects.refreshPanel(name);
    // A newly shown panel needs its columns measured at the mounted size.
    if (PANEL_COLS[name]) applyPanelColLayout(name);
  }
  catch (e) { console.error('Could not refresh panel ' + name, e); }
}

// ---- Panel row filter -------------------------------------------------
// Peripherals is absent because it has controls, not rows.
export const PANEL_FIND = new Set(['registers', 'memory', 'disassembly', 'locals']);

// Placeholders say what the filter reaches, which differs for Memory: it
// narrows the rows the address window is already showing, not the segment.
export const PANEL_FIND_PLACEHOLDER: Record<string, string> = {
  registers: 'Filter registers',
  memory: 'Filter the rows shown',
  disassembly: 'Filter instructions',
  locals: 'Filter locals'
};

// Not persisted: a filter that silently survived a reload would look like
// missing data rather than a filter.
export const panelFindText: Record<string, string> = {};
// Which panels' filter bars are open, and each one's "n of m".
export const panelFindOpen: Record<string, boolean> = {};
export const panelFindCount: Record<string, string> = {};

export function setPanelFind(name: string, text: string) {
  panelFindText[name] = text || '';
  redraw('dock');
  refreshPanel(name);
}

export function togglePanelFind(name: string) {
  if (!PANEL_FIND.has(name)) return;
  if (!panelFindOpen[name]) {
    panelFindOpen[name] = true;
    redraw('dock');
    document.querySelector<HTMLInputElement>('#panelFind-' + name + ' input')?.focus();
  } else {
    closePanelFind(name);
  }
}

export function closePanelFind(name: string) {
  panelFindOpen[name] = false;
  setPanelFind(name, '');
}

// True when there is no filter, so callers can guard a row unconditionally.
export function panelFindMatch(name: string, haystack: string) {
  const q = panelFindText[name];
  if (!q) return true;
  return String(haystack).toLowerCase().includes(q.toLowerCase());
}

export function panelFindActive(name: string) { return !!panelFindText[name]; }

export function setPanelFindCount(name: string, shown: number, total: number) {
  const text = panelFindText[name] ? shown + ' of ' + total : '';
  if (panelFindCount[name] === text) return;
  panelFindCount[name] = text;
  redraw('dock');
}

// What the dock shows (PanelDock.svelte): every panel in dock order, each
// with its place, and the splitters between them. Panels never change
// parent: the 2×2 grid is the stack wrapping, a full-width row splitter
// being the line break, so relaying out moves no panel's contents.
export type DockPanel = {
  kind: 'panel'; key: string; name: string; label: string; findable: boolean;
  mode: 'hidden' | 'docked' | 'floating' | 'mobile' | 'mobile-hidden';
  row: number; flex: string | null; height: string | null;
  rect: { x: number; y: number; w: number; h: number } | null;
};
export type DockSplitter =
  | { kind: 'hsplit'; key: string; left: string; right: string }
  | { kind: 'vsplit'; key: string; above: string[]; below: string[]; grid: boolean };
// Until the dock is laid out at boot, every panel is there and hidden, so
// that its elements exist from load on.
export let dockView = {
  items: PANEL_DEFS.map((d): DockPanel | DockSplitter => ({
    kind: 'panel', key: d.name, name: d.name, label: d.label, findable: PANEL_FIND.has(d.name),
    mode: mobileMode() ? 'mobile-hidden' : 'hidden',
    row: 0, flex: null, height: null, rect: null,
  })),
  grid: false, mobile: mobileMode(), empty: false,
  mobileTab: null as string | null,
  focusedFloat: null as string | null,
  // Each panel shown or not, and floating or not, for its chip.
  shown: {} as Record<string, { visible: boolean; floating: boolean }>,
  // The chips of panels that only exist in some modes (Locals in C, the
  // waveform and datapath tabs on a phone).
  chipShown: {} as Record<string, boolean>,
};

export function setPanelChipShown(name: string, shown: boolean) {
  if (dockView.chipShown[name] === shown) return;
  dockView = { ...dockView, chipShown: { ...dockView.chipShown, [name]: shown } };
  redraw('dock');
}

export function applyPanelDock() {
  if (!panelDock) return;

  // Keep the focus and the caret where they are: a relayout that moves a
  // panel can drop the focus, which on a phone closes the soft keyboard in
  // the middle of typing into the UART console or any other field.
  const activeEl = document.activeElement as HTMLInputElement | null;
  let restoreFocus: { el: HTMLInputElement; selStart: number | null; selEnd: number | null } | null = null;
  if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT' || activeEl.isContentEditable)) {
    const text = activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA';
    restoreFocus = { el: activeEl, selStart: text ? activeEl.selectionStart : null, selEnd: text ? activeEl.selectionEnd : null };
  }

  const dockedNames = panelDock.order.filter(n => panelDock[n].visible && !panelDock[n].floating);
  const twoCols = dockUsesTwoColumns();
  const mobile = mobileMode();
  viewEffects.syncWaveformPanelHost();
  if (document.body.dataset.booted) viewEffects.syncDatapathPanelHost();
  if (mobile) ensureMobileTab();

  // Set the dock width before laying out the grid: the row-fit clamp below
  // reads the actual available width.
  updateDockWidthForGrid();
  clampGridRowWidths();

  const mid = Math.ceil(dockedNames.length / 2);
  const rowOf = (n: string) => !twoCols ? 0 : dockedNames.indexOf(n) < mid ? 1 : 2;
  const labels = Object.fromEntries(PANEL_DEFS.map(d => [d.name, d.label]));
  const items: (DockPanel | DockSplitter)[] = [];
  const lastDocked = dockedNames[dockedNames.length - 1];
  panelDock.order.forEach(name => {
    const st = panelDock[name];
    const docked = st.visible && !st.floating;
    let flex: string | null = null, height: string | null = null;
    if (!mobile && docked) {
      if (twoCols) {
        // A dragged width is a shrinkable basis (`0 1 Npx`), so the row
        // still fits a dock narrower than the dragged total. A panel alone
        // in its row (the 3rd of 3) always spans the row.
        const row = rowOf(name);
        const rowHasPair = (row === 1 ? mid : dockedNames.length - mid) > 1;
        flex = (rowHasPair && st.wbasis && st.wbasis > 0) ? '0 1 ' + st.wbasis + 'px' : '1 1 0px';
        height = dockRowHeights && dockRowHeights[row - 1] ? dockRowHeights[row - 1] + 'px' : 'calc(50% - 3px)';
      } else {
        flex = (st.basis && st.basis > 0) ? '0 0 ' + st.basis + 'px' : '1 1 0px';
      }
    }
    // In the tabbed mobile view only the active tab is shown, even when its
    // desktop visibility is off; that is only changed by tapping a chip.
    const mode: DockPanel['mode'] = mobile ? (name === mobileTab ? 'mobile' : 'mobile-hidden')
      : !st.visible ? 'hidden' : st.floating ? 'floating' : 'docked';
    items.push({
      kind: 'panel', key: name, name, label: labels[name], findable: PANEL_FIND.has(name), mode,
      row: docked ? rowOf(name) : 0, flex, height,
      rect: mode === 'floating' ? { x: st.x, y: st.y, w: st.w, h: st.h } : null,
    });
    if (!docked || name === lastDocked) return;
    const i = dockedNames.indexOf(name);
    const next = dockedNames[i + 1];
    if (twoCols && !mobile) {
      // Between two panels of a row a column splitter; after the first
      // row the row splitter, which also breaks the line.
      if (rowOf(next) === rowOf(name)) items.push({ kind: 'hsplit', key: 'h:' + name, left: name, right: next });
      else items.push({ kind: 'vsplit', key: 'v:grid', above: dockedNames.slice(0, mid), below: dockedNames.slice(mid), grid: true });
    } else {
      items.push({ kind: 'vsplit', key: 'v:' + name, above: [name], below: [next], grid: false });
    }
  });
  dockView = {
    ...dockView, items, grid: twoCols && !mobile, mobile, mobileTab,
    shown: Object.fromEntries(panelDock.order.map(n => [n, { visible: panelDock[n].visible, floating: panelDock[n].floating }])),
    // On a phone a tab is always shown, so the "all hidden" hint never applies.
    empty: !mobile && dockedNames.length === 0,
  };
  redraw('dock');

  panelDock.order.filter(n => panelDock[n].visible && panelDock[n].floating).forEach(keepFloatInView);
  savePanelDock();
  if (restoreFocus && restoreFocus.el.isConnected && document.activeElement !== restoreFocus.el) {
    try {
      restoreFocus.el.focus();
      if (restoreFocus.selStart !== null && restoreFocus.selEnd !== null) {
        restoreFocus.el.setSelectionRange(restoreFocus.selStart, restoreFocus.selEnd);
      }
    } catch (e) { /* not focusable any more */ }
  }
}

export function keepFloatInView(name: string) {
  const st = panelDock[name];
  const el = panelEl(name);
  if (!st || !el) return;
  const maxX = window.innerWidth - 60;
  const maxY = window.innerHeight - 32;
  const x0 = st.x, y0 = st.y;
  if (st.x > maxX) st.x = Math.max(0, maxX);
  if (st.y > maxY) st.y = Math.max(0, maxY);
  if (st.x < -el.offsetWidth + 60) st.x = 0;
  if (st.y < 0) st.y = 0;
  if (st.x !== x0 || st.y !== y0) moveFloat(name);
}

// A floating panel's rectangle changed: redraw just that.
function moveFloat(name: string) {
  const st = panelDock[name];
  dockView = { ...dockView, items: dockView.items.map(it => it.kind === 'panel' && it.name === name && it.rect
    ? { ...it, rect: { x: st.x, y: st.y, w: st.w, h: st.h } } : it) };
  redraw('dock');
}

// The browser's own resize handle sized a floating panel.
let floatSaveTimer: ReturnType<typeof setTimeout> | undefined;
export function noteFloatResized(name: string, w: number, h: number) {
  const st = panelDock[name];
  if (!st || !st.floating || (st.w === w && st.h === h)) return;
  st.w = w;
  st.h = h;
  clearTimeout(floatSaveTimer);
  floatSaveTimer = setTimeout(savePanelDock, 300);
}

export function setPanelVisible(name: string, vis: boolean) {
  if (!panelDock[name]) return;
  panelDock[name].visible = vis;
  if (!vis) panelDock[name].floating = false;
  applyPanelDock();
  if (vis) refreshPanel(name);
}

export function togglePanel(name: string) {
  if (!panelDock[name]) return;
  setPanelVisible(name, !panelDock[name].visible);
}

export function togglePanelFloat(name: string) {
  const st = panelDock[name];
  if (!st || !st.visible) return;
  st.floating = !st.floating;
  if (st.floating) {
    if (st.x > window.innerWidth - 120 || st.x < 0) st.x = Math.max(20, (window.innerWidth - st.w) / 2);
    if (st.y > window.innerHeight - 80 || st.y < 0) st.y = Math.max(20, (window.innerHeight - st.h) / 3);
  }
  applyPanelDock();
  refreshPanel(name);
}

// Dragging a floating panel by its header.
export function onFloatDragStart(e: PointerEvent, name: string) {
  const st = panelDock[name];
  if (!st || !st.floating) return;
  if (targetEl(e)?.closest('.panel-hdr-btn')) return;
  floatDrag = { name, startX: e.clientX, startY: e.clientY, origX: st.x, origY: st.y };
  dockView = { ...dockView, focusedFloat: name };
  redraw('dock');
  (e.currentTarget as Element | null)?.setPointerCapture?.(e.pointerId);
  e.preventDefault();
}

export function onFloatDragMove(e: PointerEvent) {
  if (!floatDrag) return;
  const st = panelDock[floatDrag.name];
  const el = panelEl(floatDrag.name);
  if (!el) return;
  st.x = Math.max(-el.offsetWidth + 60, Math.min(floatDrag.origX + (e.clientX - floatDrag.startX), window.innerWidth - 60));
  st.y = Math.max(0, Math.min(floatDrag.origY + (e.clientY - floatDrag.startY), window.innerHeight - 32));
  moveFloat(floatDrag.name);
}

export function onFloatDragEnd() {
  if (!floatDrag) return;
  floatDrag = null;
  savePanelDock();
}

// A splitter being dragged: which, where the pointer started, and the
// sizes it started from. A dragged size is always the start size plus the
// whole distance moved, never accumulated move by move, so a small drag
// cannot run away.
let splitDrag: { sp: DockSplitter; start: number; a: number; b: number } | null = null;

function dragCursor(cursor: string) {
  document.body.style.cursor = cursor;
  document.body.style.userSelect = cursor ? 'none' : '';
}

export function onSplitterDown(e: PointerEvent, sp: DockSplitter) {
  const h = (n: string) => panelEl(n)?.offsetHeight ?? 0;
  const w = (n: string) => panelEl(n)?.offsetWidth ?? 0;
  if (sp.kind === 'hsplit') {
    splitDrag = { sp, start: e.clientX, a: w(sp.left), b: w(sp.right) };
  } else {
    splitDrag = { sp, start: e.clientY, a: h(sp.above[0]), b: h(sp.below[0]) };
  }
  (e.currentTarget as Element | null)?.setPointerCapture?.(e.pointerId);
  dragCursor(sp.kind === 'hsplit' ? 'col-resize' : 'row-resize');
  e.preventDefault();
}

export function onSplitterMove(e: PointerEvent) {
  if (!splitDrag) return;
  const { sp, start, a, b } = splitDrag;
  if (sp.kind === 'hsplit') {
    const dx = e.clientX - start;
    panelDock[sp.left].wbasis = Math.max(MIN_COL_W, a + dx);
    panelDock[sp.right].wbasis = Math.max(MIN_COL_W, b - dx);
  } else {
    const dy = e.clientY - start;
    if (sp.grid) dockRowHeights = [Math.max(90, a + dy), Math.max(90, b - dy)];
    else {
      panelDock[sp.above[0]].basis = Math.max(90, a + dy);
      panelDock[sp.below[0]].basis = Math.max(90, b - dy);
    }
  }
  applyPanelDock();
}

export function onSplitterUp() {
  if (!splitDrag) return;
  const { sp } = splitDrag;
  splitDrag = null;
  dragCursor('');
  if (sp.kind === 'hsplit') {
    // Never persist a pair wider than its row: scale it down to fit, each
    // column keeping at least MIN_COL_W and the pair its dragged ratio.
    const available = byId('panelStack')?.clientWidth ?? 0;
    const l = panelDock[sp.left], r = panelDock[sp.right];
    const total = l.wbasis + r.wbasis;
    if (available > 0 && total + 6 > available) {
      const extra = Math.max(0, available - 6 - 2 * MIN_COL_W);
      l.wbasis = MIN_COL_W + Math.round((l.wbasis / total) * extra);
      r.wbasis = Math.max(MIN_COL_W, available - 6 - l.wbasis);
    }
  } else if (!sp.grid) {
    // The single column: every docked panel keeps the height it now has.
    panelDock.order.forEach(n => {
      const st = panelDock[n];
      const el = panelEl(n);
      if (el && st.visible && !st.floating) st.basis = el.offsetHeight;
    });
  }
  applyPanelDock();
}

// A double click evens out what the splitter divides.
export function onSplitterReset(sp: DockSplitter) {
  if (sp.kind === 'hsplit') panelDock.order.forEach(n => { panelDock[n].wbasis = 0; });
  else {
    dockRowHeights = null;
    panelDock.order.forEach(n => { panelDock[n].basis = 0; });
  }
  applyPanelDock();
}

// A chip in the tab strip: on a phone it shows that one panel, as a tab;
// otherwise it shows or hides it.
export function onPanelChip(name: string) {
  if (mobileMode()) {
    if (!panelDock[name].visible) setPanelVisible(name, true);
    setMobileTab(name);
  } else {
    togglePanel(name);
  }
}

export function initPanelDock() {
  panelDock = loadPanelDock();
  applyPanelDock();
  panelDock.order.forEach((name: string) => { if (isPanelVisible(name)) refreshPanel(name); });
  viewEffects.updateLocalsPanelAvailability();
  viewEffects.updateWaveformPanelAvailability();
  // Wire up the intra-panel column-resize separators (Registers /
  // Memory / Disassembly) and apply any persisted per-panel widths.
  initPanelColResizers();
  let lastLayoutWidth = window.innerWidth;
  window.addEventListener('resize', () => {
    // While a form field is focused (UART console, memory address box,
    // find/replace, …), a mobile on-screen keyboard open/close fires a
    // window resize (visual viewport). Relayouting the panel stack during
    // typing would move the focused node and can dismiss the keyboard, so
    // skip every panel/layout adjustment in that case.
    // A keyboard changes only the height, so a change of width (a window
    // resized, a phone turned) is always laid out, or the page could stay
    // in the other side's layout.
    const ae = document.activeElement as HTMLElement | null;
    const widthChanged = window.innerWidth !== lastLayoutWidth;
    lastLayoutWidth = window.innerWidth;
    if (!widthChanged && ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable)) {
      return;
    }
    let moved = false;
    PANEL_DEFS.forEach(({ name }) => {
      const st = panelDock[name];
      if (st.visible && st.floating) { keepFloatInView(name); moved = true; }
    });
    if (moved) savePanelDock();
    // Keep the 2×2 grid width in sync when the viewport size changes.
    if (dockUsesTwoColumns() || dockSavedWidth !== null) updateDockWidthForGrid();
    // The waveform and datapath panels exist only below the breakpoint,
    // and their chips are not part of the state applyPanelDock() re-applies.
    viewEffects.updateWaveformPanelAvailability();
    if (document.body.dataset.booted) viewEffects.updateDatapathPanelAvailability();
    // Re-apply when crossing the mobile/desktop breakpoint so the layout
    // switches between the tabbed mobile view and the dock/grid view, even
    // with every panel hidden.
    if (mobileMode() !== dockView.mobile || mobileMode() || panelDock.order.some(n => panelDock[n].visible)) {
      applyPanelDock();
    }
  });
}
