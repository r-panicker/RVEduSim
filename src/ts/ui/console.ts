// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Console retention, export and toolbar status messages.
import { downloadTextFile } from './download-file';
import { redrawToolbar, toolbar } from './toolbar-state';
import { redraw, redrawDeferred } from './views.svelte';

// What the console shows (Console.svelte), oldest first.
export const consoleLines: { text: string | null; cls: string }[] = [];

export const CONSOLE_LIMIT = 5000;

export let consoleDropped = 0;

export function log(msg: string | null, type = 'info') {
  consoleLines.push({ text: msg, cls: type });
  if (consoleLines.length > CONSOLE_LIMIT) {
    consoleDropped += consoleLines.length - CONSOLE_LIMIT;
    consoleLines.splice(0, consoleLines.length - CONSOLE_LIMIT);
  }
  redrawDeferred('console');
}

export function clearLog() {
  consoleLines.length = 0;
  consoleDropped = 0;
  redraw('console');
}

export function saveConsoleLog() {
  const note = consoleDropped ? `${consoleDropped} earlier messages were discarded.\n` : '';
  downloadTextFile('rvedusim-console.log', note + consoleLines.map(line => line.text ?? '').join('\n'));
}

export function setStatus(msg: string | null, type = '') {
  toolbar.status = { text: msg, colour: type === 'error' ? '#f38ba8' : type === 'success' ? '#a6e3a1' : '#a6adc8' };
  redrawToolbar();
}
