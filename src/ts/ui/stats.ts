// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Execution metrics shared by the functional, pipeline and HDL engines.

import { hdlActivity } from '../hdl/state';
import { cpuHz, fmtHz, fmtSimTime } from '../machine/clock';
import { pipeline } from '../machine/pipeline';
import { clock, cpu, run, ui } from '../machine/state';

import { redrawToolbar, toolbar, type StatSeg } from './toolbar-state';

// "Cycles" depends on the model: one per instruction single-cycle, the
// table's count multi-cycle, clock edges pipelined and in HDL mode.
export function updateStats() {
  const hdl = ui.engine === 'hdl';
  const piped = !hdl && pipeline.on;
  const multi = !hdl && pipeline.arch === 'multi';
  const pacing = clock.pace === 'real' && (hdl ? !!(hdlActivity.play || hdlActivity.live || hdlActivity.chunked) : run.running);
  const text = (s: string): StatSeg => ({ k: 'text', s });
  const lead: StatSeg[][] = [
    [text(fmtSimTime(cpu.totalCycles)), ...(pacing && clock.rtRatio < 0.95
      ? [text(' '), { k: 'lag', s: '×' + clock.rtRatio.toFixed(2) + ' real time' } as StatSeg] : [])],
    [text('Cycles: ' + cpu.totalCycles + ' '), { k: 'tag', s: hdl ? 'hw' : piped ? 'pipe' : multi ? 'multi' : 'single' }],
  ];
  const tail: StatSeg[][] = [[text('Instr: ' + cpu.instructionCount)]];
  if ((piped || multi) && cpu.instructionCount) tail.push([text('CPI: ' + (cpu.totalCycles / cpu.instructionCount).toFixed(2))]);
  if (piped && pipeline.predictor.on && pipeline.regs) tail.push([text('Mispredicts: ' + pipeline.regs.mispredicts)]);
  tail.push([text('PC: '), { k: 'pc', s: formatPC() }]);
  // Two halves of about equal width, which a phone stacks rather than
  // squeeze the status message beside them.
  if (tail.length > 2) lead.push(tail.shift()!);
  const title = (hdl
    ? 'Clock cycles counted by your Verilog simulation, and instructions retired'
    : piped
    ? 'Clock cycles of the 5-stage pipeline, instructions retired, and cycles per instruction'
    : multi
    ? 'Cycles from the per-category table in Settings > Simulation, instructions executed, ' +
      'and cycles per instruction'
    : 'One cycle per instruction, and instructions executed') +
    '. The time is those cycles at ' + fmtHz(cpuHz()) + ' (CLK_DIV_BITS ' + clock.divBits + ', in Settings)' +
    '. PC is ' + (piped ? 'PCF, the address being fetched.' : 'the address of the instruction about to execute.');
  toolbar.stats = { lead, tail, title };
  redrawToolbar();
}

// The program counter is the number you actually watch while stepping, so
// it lives in the always-on metrics run rather than only in the status
// message, which any later message overwrites.
export function formatPC() {
  return '0x' + ((typeof cpu.pc === 'number' ? cpu.pc : 0) >>> 0).toString(16).padStart(8, '0');
}
