// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// HDL overrides for the shared execution toolbar.
import { hdlActivity, hdlConfig, hdlIsActive, hdlRec } from '../hdl/state';
import { hdlWrappers } from '../hdl/verilog';
import { program, ui } from '../machine/state';
import { redrawToolbar, toolbar } from './toolbar-state';

export function hdlUpdateToolbar() {
  // Applies in both modes: switching engines mid-run would let the two
  // of them execute at the same time.
  const busy = hdlIsActive();
  toolbar.engLocked = busy;
  if (ui.engine !== 'hdl') { redrawToolbar(); return; }
  const ready = !!(program.assembled && hdlWrappers().length === 1 && !busy);
  const resuming = !!(hdlRec.trace && hdlConfig.traceEnabled);
  const runOn = ready || !!hdlActivity.live || !!hdlActivity.chunked || !!hdlActivity.play;
  toolbar.run = {
    on: runOn, dim: !runOn,
    label: (hdlActivity.play || hdlActivity.live || hdlActivity.chunked) ? 'Pause' : (resuming && hdlRec.idx > 0) ? 'Resume' : 'Run HDL',
    title: hdlActivity.running && hdlConfig.synthEnabled && !hdlActivity.live && !hdlActivity.chunked
      ? 'A run with post-synthesis simulation on is simulated in one go and cannot be paused; Reset stops it'
      : resuming
      ? 'Continue the hardware run to the next breakpoint, recording another ' +
        hdlConfig.cycleBudget + ' cycles if it reaches the end (Reset to start over)'
      : 'Simulate your Verilog, stopping at the first breakpoint or after ' +
        hdlConfig.cycleBudget + ' cycles',
  };
  toolbar.step = { on: ready && hdlConfig.traceEnabled,
    title: hdlConfig.traceEnabled ? 'Advance one instruction through the recorded hardware trace'
                                  : 'Stepping needs the Trace option under Settings > Simulation' };
  toolbar.back = { on: ready && hdlConfig.traceEnabled && !!hdlRec.trace && hdlRec.idx > 0,
    title: 'Step back - possible because the run is a recording, not a live simulation' };
  if (busy) toolbar.reset = { on: true, title: 'Stop this simulation and discard the recording' };
  redrawToolbar();
}
