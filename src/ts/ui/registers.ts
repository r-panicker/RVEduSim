// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Register view model and display formatting.

import { hdlRec } from '../hdl/state';
import { ABI_NAMES } from '../isa/instructions';
import { cpu, ui } from '../machine/state';
import { panelFindMatch, setPanelFindCount } from './panels';
import { viewEffects } from './view-effects';
import { redraw } from './views.svelte';

// In HDL mode the visible state is reconstructed by replaying the recording
// from reset on every seek, so an edit to a register or a memory word is
// discarded by the next Step. vvp cannot be paused and resumed from an
// altered state, so there is nothing to write an edit into: the honest
// thing is to show these read-only rather than accept a change that
// silently reverts. Inputs still work - they go through the Peripherals
// panel, which re-simulates the run with the new value.
export const REPLAYED_STATE_TITLE =
  'Read-only in HDL mode: state is replayed from the recording, so an edit ' +
  'would be discarded on the next Step. Change inputs in the Peripherals panel.';

export const TEXT_RO_TITLE =
  'Text segment is read-only in Memory View (edit in Code Editor and Assemble)';

// Every edit entry point (see ui/memory-register-views.ts) guards on this as
// well as rendering the cell read-only: a keyboard shortcut or a row
// rendered before the engine switched can still reach one.
export function stateIsReplayed() { return ui.engine === 'hdl'; }

export type RegRow = { i: number; name: string; hex: string; dec: string; changed: boolean; unknown: boolean };

// What the Registers panel shows, rebuilt by updateRegisters(). `editGen`
// changes when an inline edit ends, so the rows are drawn afresh.
export let regModel = { rows: [] as RegRow[], signed: true, readOnly: false, regMissing: false, editGen: 0 };

export let regEditGen = 0;

export function bumpRegEditGen() { regEditGen++; }

export function updateRegisters() {
  const rows: RegRow[] = [];
  // Hardware registers power up undefined. The functional model can afford
  // to show them as zero; the RTL cannot, and papering over that would hide
  // exactly the kind of bug HDL mode exists to find.
  const known = ui.engine === 'hdl' && hdlRec.trace ? hdlRec.regKnown : null;
  for (let i = 0; i < 32; i++) {
    const name = ABI_NAMES[i];
    const val = cpu.regs[i];
    const uval = val >>> 0;
    const decVal = ui.regDecSigned ? val : uval;
    if (!panelFindMatch('registers',
      `x${i} ${name} ${uval.toString(16).padStart(8, '0')} ${decVal}`)) continue;
    const unknown = !!known && i > 0 && !known[i];
    rows.push({
      i, name, changed: i === cpu.lastChangedReg, unknown,
      hex: unknown ? 'xxxxxxxx' : uval.toString(16).padStart(8, '0'), dec: unknown ? '?' : String(decVal),
    });
  }
  // If the register file could not be reached inside the uploaded design,
  // every value here would be a guess, and the panel says so instead.
  regModel = {
    rows, signed: ui.regDecSigned, readOnly: stateIsReplayed(), editGen: regEditGen,
    regMissing: !!(ui.engine === 'hdl' && hdlRec.trace && !hdlRec.trace.regBank),
  };
  redraw('registers');
  setPanelFindCount('registers', rows.length, 32);
  viewEffects.registersChanged();
}

export function setRegDecSigned(signed: boolean) {
  ui.regDecSigned = !!signed;
  updateRegisters();
}
