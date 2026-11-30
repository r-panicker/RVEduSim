// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Keeps visible MMIO rows in sync with live peripheral inputs.

import { run } from '../machine/state';
import { byId } from './dom';
import { updateMemoryView } from './memory-register-views';

// An MMIO input register (DIP, buttons, the accelerometer word) is read
// straight out of live peripheral state, so the memory view is stale the
// moment an input moves. Refresh it here rather than in each handler, so
// no future input path can be forgotten. Skipped while the functional
// engine is running, where it would cost a re-render per batch.
export let hdlInPeriphRefresh = false;
export function hdlRefreshMmioView() {
  if (hdlInPeriphRefresh || run.running) return;
  const addrEl = byId<HTMLInputElement>('memAddr');
  if (!addrEl) return;
  const base = parseInt(addrEl.value, 16);
  if (!(base >= 0xFFF00000)) return;
  hdlInPeriphRefresh = true;
  try { updateMemoryView(); } finally { hdlInPeriphRefresh = false; }
}
