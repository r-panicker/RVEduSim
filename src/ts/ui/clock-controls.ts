// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// The Clock setting: CLK_DIV_BITS and Max speed or Real time. Settings
// shows them, and the frequency, from the clock state.

import { uartCharCycles } from '../machine/clock';
import { clock, uart } from '../machine/state';
import { setUartSendMode } from '../machine/uart';
import { redraw } from './views.svelte';
import { viewEffects } from './view-effects';

import { updateStats } from './stats';

const listeners: Array<() => void> = [];

// Called after the clock or the pacing changes, e.g. to pace a live run.
export function onClockChange(fn: () => void): void { listeners.push(fn); }

function changed(): void {
  redraw('settings');
  updateStats();
  for (const fn of listeners) fn();
}

export function setClkDivBits(v: number | string): void {
  const n = parseInt(String(v), 10);
  if (!Number.isFinite(n)) return;
  const next = Math.max(0, Math.min(26, n));
  if (next === clock.divBits) return;
  clock.divBits = next;
  uart.charInstr = uartCharCycles();
  setUartSendMode(uart.sendMode);
  viewEffects.resetSimulation();
  changed();
}

export function setRunPace(v: string): void {
  const next = v === 'real' ? 'real' : 'max';
  if (next === clock.pace) return;
  clock.pace = next;
  viewEffects.resetSimulation();
  changed();
}
