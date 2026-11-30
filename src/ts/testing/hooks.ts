// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Test-only accessors and recording fixtures. Never imported by production startup.
import { cProgram } from '../c/state';
import { hdlVcdText } from '../hdl/checkpoints';
import { HDL_STIM_DIP } from '../hdl/compile';
import { hdlOnInputChanged } from '../hdl/inputs';
import { hdlRegBankPath } from '../hdl/memory-images';
import { hdlSourcesChanged } from '../hdl/sources';
import { hdlBuild, hdlConfig, hdlRec, hdlSources, TimedByte, TimedInput } from '../hdl/state';
import { hdlParseTrace } from '../hdl/trace';
import { board, cpu, oled, program, run, stepHistory, uart, ui } from '../machine/state';
import { editorState } from '../ui/editor-state';
import { updatePeripherals } from '../ui/peripherals';
import { waveParsed, waveSignals, waveSpan, waveStart, waveTicksPerCycle } from '../ui/waveform';
export function createTestHooks() {
  return {
    getLanguageMode: () => editorState.language,
    getPcToCLineMap: () => cProgram.pcToLine,
    getRegs: () => cpu.regs,
    getPc: () => cpu.pc,
    getMachineCode: () => program.machineCode,
    getBreakpoints: () => run.breakpoints,
    getCurrentExecLine: () => run.currentLine,
    getExecHistory: () => stepHistory.entries,
    getOledBuffer: () => oled.pages[oled.front],
    getHdlLastVcd: () => hdlVcdText(hdlBuild.lastVcd),
    getWaveState: () => ({
    parsed: waveParsed,
    signals: waveSignals.slice(),
    start: waveStart,
    span: waveSpan,
    ticksPerCycle: waveParsed ? waveTicksPerCycle(waveParsed) : null
    }),
    getHdlFiles: () => hdlSources.files,
    setDipSwitches: (v: number) => {
      board.dip = v & 0xFFFF;
      updatePeripherals();
      hdlOnInputChanged(HDL_STIM_DIP, board.dip & 0xFFFF);
    },
    getLedState: () => board.leds,
    getSimEngineMode: () => ui.engine,
    getHdlTrace: () => hdlRec.trace,
    getHdlIndex: () => hdlRec.idx,
    hdlLoadTrace: (stdout: string, budget: number) => {
      hdlRec.trace = hdlParseTrace(stdout);
      hdlRec.trace.budget = budget || hdlConfig.cycleBudget;
      hdlRec.trace.regBank = hdlRegBankPath();
      hdlRec.idx = 0;
      return hdlRec.trace;
    },
    hdlSetBase: (b: Partial<typeof hdlRec.base>) => { hdlRec.base = Object.assign({}, hdlRec.base, b); },
    hdlSetStim: (list: TimedInput[]) => { hdlRec.stim = list.slice(); },
    hdlSetRx: (list: TimedByte[]) => { hdlRec.rx = list.slice(); },
    getUartPending: () => uart.pending.slice(),
    getUartRxState: () => ({ byte: uart.rxByte, full: uart.rxFull, dropped: uart.rxDroppedTotal }),
    hdlSetSources: (list: { name: string; src: string }[]) => {
      hdlSources.files = list.map(f => ({ name: f.name, src: f.src }));
      hdlSourcesChanged();
    }
  };
}
