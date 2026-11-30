// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

import { viewEffects } from './view-effects';
// The microarchitecture setting and the pipeline's settings: the hazard
// unit's switches and the branch predictor, in Settings and on the
// datapath strip, which show them from the pipeline state. The pipeline
// itself is machine/pipeline.ts.

import { pipeline } from '../machine/pipeline';
import { run } from '../machine/state';

import { log } from './console';
import { resetAll } from './run-control';
import { redraw } from './views.svelte';

// Switching microarchitecture starts the program again: a pipeline
// cannot be conjured from the middle of a single-cycle run, and the
// cycle count so far would belong to the other model.
export const JS_ARCH_LOG: Record<typeof pipeline.arch, string> = {
  single: 'Single-cycle: one cycle per instruction.',
  multi: 'Multi-cycle: cycles per instruction from the table in Settings.',
  pipe: '5-stage pipeline: Step and Back move one clock cycle.'
};
export function setJsArch(name: string) {
  const a: typeof pipeline.arch = name in JS_ARCH_LOG ? name as typeof pipeline.arch : 'single';
  if (a === pipeline.arch) { pipeSettingsChanged(); return; }
  if (run.running) {
    run.running = false;
    if (run.timerId) { clearTimeout(run.timerId); run.timerId = null; }
  }
  pipeline.arch = a;
  pipeline.on = a === 'pipe';
  resetAll();
  log(JS_ARCH_LOG[a], 'info');
  pipeSettingsChanged();
  viewEffects.dpOnStateChange();
}
export function pipeSetMode(on: boolean) { setJsArch(on ? 'pipe' : 'single'); }

// After any change to the pipeline's settings, by a control or by Reset
// Tab: Settings and the strip show them, and the strip's diagram follows
// them (its mode and drawing are dpOnModeChange's).
export function pipeSettingsChanged() {
  redraw('settings');
  redraw('datapath');
  viewEffects.dpOnModeChange();
}

export function setPipeHazard(key: keyof typeof pipeline.hazards, on: boolean) {
  pipeline.hazards[key] = on;
  pipeSettingsChanged();
}

// A different predictor is different hardware: start the program again.
export function setPipePredictor(part: Partial<typeof pipeline.predictor>) {
  Object.assign(pipeline.predictor, part);
  if (pipeline.predictor.bits !== 2) pipeline.predictor.bits = 1;
  if (pipeline.on) {
    if (run.running) { run.running = false; if (run.timerId) { clearTimeout(run.timerId); run.timerId = null; } }
    resetAll();
  }
  pipeSettingsChanged();
}
