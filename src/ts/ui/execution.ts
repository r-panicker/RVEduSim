// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Assembly preparation, instruction execution, breakpoints and editor markers.

import { assemble } from '../asm/assembler';
import { cProgram } from '../c/state';
import { errorMessage } from '../errors';
import { hdlIsActive } from '../hdl/state';
import { INSTRUCTIONS, PSEUDO_INSTRUCTIONS } from '../isa/instructions';
import { instrCycles } from '../machine/cycles';
import { decodeAndExecute, fetchInstruction } from '../machine/execute';
import { readMem } from '../machine/memory';
import { pipeline } from '../machine/pipeline';
import { cpu, layout, program, run, uart, ui, type MachineLine } from '../machine/state';
import { uartTickDelivery } from '../machine/uart';
import { log, setStatus } from './console';
import { updateDisassembly } from './disassembly';
import { RISCV_INSTRUCTIONS_SET, setExecLineEffect, setPipeStagesEffect, updateLineNumbers } from './editor';
import { editor } from './editor-document';
import { editorState } from './editor-state';
import { updateMemoryView } from './memory-register-views';
import { setUartStatusNote, updatePeripherals } from './peripherals';

let execMarkerSuppressed = false;

function executionActive() {
  return run.running || (ui.engine === 'hdl' && hdlIsActive());
}

export function hideExecMarker() {
  run.currentLine = -1;
  if (editorState.cm) {
    editorState.cm.dispatch({
      effects: [setExecLineEffect.of(-1), setPipeStagesEffect.of([])]
    });
  }
}

export function sourceLineForPc(addr: number): number {
  if (editorState.language === 'c') {
    if (cProgram.pcToLine && cProgram.pcToLine.has(addr)) return cProgram.pcToLine.get(addr) ?? -1;
    if (program.labels && program.labels['main'] !== undefined && addr < program.labels['main'] && cProgram.pcToLine) {
      const mainAddr = program.labels['main'];
      if (cProgram.pcToLine.has(mainAddr)) return cProgram.pcToLine.get(mainAddr) ?? -1;
    }
    return -1;
  }
  const line = program.pcToLine.get(addr);
  return line === undefined ? -1 : line;
}

export function pipeStageLines() {
  if (!pipeline.on || ui.engine === 'hdl' || !pipeline.regs || !program.assembled) return [];
  const byLine = new Map();
  const add = (addr: number, letter: string) => {
    const line = sourceLineForPc(addr >>> 0);
    if (line < 1) return;
    byLine.set(line, (byLine.has(line) ? byLine.get(line) + ' ' : '') + letter);
  };
  if (!run.finished && readMem(cpu.pc >>> 0, 4, true)) add(cpu.pc, 'F');
  const regs = pipeline.regs;
  (['D', 'E', 'M', 'W'] as const).forEach(k => { const r = regs[k]; if (r) add(r.pc, k); });
  return Array.from(byLine.entries()).sort((a, b) => a[0] - b[0]);
}

export function highlightCurrentLine() {
  if (!editorState.cm) return;
  if (executionActive()) {
    if (!execMarkerSuppressed) {
      editorState.cm.dispatch({
        effects: [setExecLineEffect.of(-1), setPipeStagesEffect.of([])]
      });
      execMarkerSuppressed = true;
    }
    return;
  }
  execMarkerSuppressed = false;
  editorState.cm.dispatch({
    effects: [setExecLineEffect.of(run.currentLine), setPipeStagesEffect.of(pipeStageLines())]
  });
  if (run.currentLine >= 1 && run.currentLine <= editorState.cm.state.doc.lines) {
    centreEditorLine(editorState.cm.state.doc.line(run.currentLine).from);
  }
}

// Run transitions clear the marker once and restore it at the paused PC.
// Intermediate snapshots leave CodeMirror and the reader's scroll position alone.
export function syncExecMarker() {
  if (executionActive() || execMarkerSuppressed) highlightCurrentLine();
}

// CodeMirror's scrollIntoView also scrolls every scrollable ancestor, so
// on a phone each step would drag the page back up to the editor.
export function centreEditorLine(pos: number) {
  const cm = editorState.cm;
  if (!cm) return;
  const sc = cm.scrollDOM;
  if (!sc.clientHeight) return;
  const blk = cm.lineBlockAt(pos);
  const docTop = cm.documentTop - sc.getBoundingClientRect().top + sc.scrollTop;
  sc.scrollTop = Math.max(0, docTop + blk.top + blk.height / 2 - sc.clientHeight / 2);
  sc.scrollLeft = 0;
}

export function findNextValidInstructionLine(targetLine: number) {
  const totalLines: number = editorState.cm ? editorState.cm.state.doc.lines : (editor ? editor.value.split('\n').length : 1);
  if (targetLine < 1) targetLine = 1;
  if (targetLine > totalLines) targetLine = totalLines;

  if (editorState.language === 'c') {
    if (program.assembled && cProgram.lineToFirstPc && cProgram.lineToFirstPc.size > 0 && editorState.lastAssembledCode === (editor ? editor.value : null)) {
      if (cProgram.lineToFirstPc.has(targetLine)) return targetLine;
      const validCLines = Array.from(cProgram.lineToFirstPc.keys()).sort((a, b) => a - b);
      const next = validCLines.find(l => l >= targetLine);
      if (next !== undefined) return next;
      return validCLines[validCLines.length - 1] || targetLine;
    }
    let current = targetLine;
    while (current <= totalLines) {
      let lineText = '';
      if (editorState.cm && current <= editorState.cm.state.doc.lines) {
        lineText = editorState.cm.state.doc.line(current).text.trim();
      } else {
        const allLines = editor ? editor.value.split('\n') : [];
        lineText = (allLines[current - 1] || '').trim();
      }
      if (lineText && !lineText.startsWith('//') && !lineText.startsWith('/*') && !lineText.startsWith('*') && lineText !== '{' && lineText !== '}') {
        return current;
      }
      current++;
    }
    return targetLine;
  }

  // 1. If currently assembled and code is up to date, use program.machineCode source mapping
  if (program.assembled && Array.isArray(program.machineCode) && program.machineCode.length > 0 && editorState.lastAssembledCode === (editor ? editor.value : null)) {
    const validLines: number[] = [];
    for (const item of program.machineCode) {
      if (!item.error && item.line && !validLines.includes(item.line)) {
        validLines.push(item.line);
      }
    }
    validLines.sort((a, b) => a - b);
    if (validLines.length > 0) {
      if (validLines.includes(targetLine)) return targetLine;
      const next = validLines.find(l => l >= targetLine);
      if (next !== undefined) return next;
      return validLines[validLines.length - 1];
    }
  }

  // 2. Parse source lines to find next executable instruction
  function checkLineIsInstruction(lineNo: number) {
    let text = '';
    if (editorState.cm) {
      if (lineNo < 1 || lineNo > editorState.cm.state.doc.lines) return false;
      text = editorState.cm.state.doc.line(lineNo).text;
    } else {
      const allLines = editor ? editor.value.split('\n') : [];
      if (lineNo < 1 || lineNo > allLines.length) return false;
      text = allLines[lineNo - 1];
    }

    let code = text.split('#')[0].split(';')[0].trim();
    if (!code) return false;

    const labelMatch = code.match(/^([a-zA-Z_.$][\w.$]*\s*:\s*)(.*)$/);
    if (labelMatch) {
      code = labelMatch[2].trim();
      if (!code) return false;
    }

    if (code.includes('=')) return false;
    if (code.startsWith('.')) return false;

    const m = code.match(/^([a-zA-Z_.$][\w.$]*)/);
    if (!m) return false;
    const mnem = m[1].toLowerCase();

    if ((INSTRUCTIONS[mnem])) return true;
    if ((PSEUDO_INSTRUCTIONS[mnem])) return true;
    if ((RISCV_INSTRUCTIONS_SET.has(mnem))) return true;

    return false;
  }

  if (checkLineIsInstruction(targetLine)) {
    return targetLine;
  }

  for (let i = targetLine + 1; i <= totalLines; i++) {
    if (checkLineIsInstruction(i)) {
      return i;
    }
  }

  for (let i = targetLine - 1; i >= 1; i--) {
    if (checkLineIsInstruction(i)) {
      return i;
    }
  }

  return targetLine;
}

export function toggleBreakpoint(requestedLine: number) {
  if (!requestedLine || requestedLine < 1) {
    log('Invalid breakpoint line number.', 'warn');
    return;
  }

  const effectiveLine = findNextValidInstructionLine(requestedLine);
  const isMoved = (effectiveLine !== requestedLine);

  if (run.breakpoints.has(effectiveLine)) {
    run.breakpoints.delete(effectiveLine);
    log(`Breakpoint removed at line ${effectiveLine}.`, 'info');
  } else {
    run.breakpoints.add(effectiveLine);
    if (isMoved) {
      log(`Breakpoint set at line ${effectiveLine} (moved from line ${requestedLine} to next valid instruction).`, 'info');
    } else {
      log(`Breakpoint set at line ${effectiveLine}.`, 'info');
    }
  }
  updateLineNumbers();
  highlightCurrentLine();
}

export function editorCursorLine() {
  return editor.value.substring(0, editor.selectionStart || 0).split('\n').length;
}

export function prepareAssembly() {
  const source = editor.value;
  if (!source.trim()) {
    log('No assembly code to assemble.', 'error');
    setStatus('Error: No code', 'error');
    return null;
  }
  cProgram.functionLocals = new Map();
  try {
    log('Assembling...', 'info');
    const mc = assemble(source, layout.baseAddress, { language: editorState.language, report: log });
    program.machineCode = mc;
    let hasError = false;
    for (const item of mc) {
      if (item.error) {
        log(`Line ${item.line}: ${item.error}`, 'error');
        hasError = true;
      }
    }
    if (hasError) {
      setStatus('Assembly failed — see errors below', 'error');
      updateDisassembly();
      return null;
    }
    return mc;
  } catch (e) {
    log(`Assembly error: ${errorMessage(e)}`, 'error');
    setStatus('Error: ' + errorMessage(e), 'error');
    return null;
  }
}

export function executeOne() {
  const addr = cpu.pc;
  const instr32 = fetchInstruction(addr);
  if (instr32 === 0) { cpu.pc += 4; return; }
  cpu.instructionCount++;
  // Counted after the instruction, so one that reads CYCLECOUNT sees the
  // cycles before it, as on the hardware: the first instruction reads 0.
  cpu.pc = decodeAndExecute(instr32, addr);
  cpu.totalCycles += pipeline.arch === 'multi' ? instrCycles(instr32) : 1;
  cpu.lastChangedReg = cpu.lastExecutedRd;
  uartClockTick();
}

// Clock pending UART input onto the wire as each character's time comes.
export function uartClockTick() {
  if (uart.pending.length) {
    const before = uart.pending.length;
    uartTickDelivery();
    if (uart.pending.length !== before) {
      if (!uart.pending.length) setUartStatusNote('Send complete');
      // A run refreshes the panels once per batch instead.
      if (!run.running) {
        updatePeripherals();
        updateMemoryView();
      }
    }
  }
}

export function firstExecutableLine(mc: MachineLine[]) {
  for (const item of mc) {
    if (!item.error && item.bytes) return item.line;
  }
  return -1;
}

export function highlightFirstLine(mc: MachineLine[]) {
  run.currentLine = firstExecutableLine(mc);
  highlightCurrentLine();
}

