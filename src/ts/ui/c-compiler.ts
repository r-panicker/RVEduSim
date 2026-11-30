// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Compiles C with Godbolt Compiler Explorer and installs a current, assembled program.

import { buildCVariableLocations } from '../c/locals';
import { viewEffects } from './view-effects';

import { DATA_DIRECTIVE_WIDTH, DATA_SECTION_DIRECTIVES, assemble, parseStringLiteral, setSection } from '../asm/assembler';
import { parseImm } from '../asm/operands';
import { cProgram, compilerConfig } from '../c/state';
import { loadProgram } from '../machine/reset';
import { layout, program, run, type MachineLine } from '../machine/state';
import { log, setStatus } from './console';
import { updateDisassembly } from './disassembly';
import { editor } from './editor-document';
import { editorState } from './editor-state';
import { highlightCurrentLine } from './execution';
import { updateMemSubTabs, updateMemoryView } from './memory-register-views';
import { resetPeriphFoldState } from './peripherals';
import { updateStats } from './stats';

import { errorMessage } from '../errors';

export function highlightFirstCLine(mc: MachineLine[]) {
  let firstCLine = -1;
  if (program.labels && program.labels['main'] !== undefined) {
    const mainAddr = program.labels['main'];
    if (cProgram.pcToLine.has(mainAddr)) {
      firstCLine = cProgram.pcToLine.get(mainAddr) ?? -1;
    }
  }
  if (firstCLine === -1) {
    for (const item of mc) {
      if (item.cLine && item.cLine >= 1) {
        firstCLine = item.cLine;
        break;
      }
    }
  }
  run.currentLine = firstCLine;
  highlightCurrentLine();
}

export function warnAboutLibgccHelpers(asm: GodboltAsmLine[] | undefined, optLevel: string) {
  const names = new Set<string>();
  for (const item of (asm || [])) {
    const t = (item && item.text) || '';
    let m: RegExpExecArray | null;
    LIBGCC_HELPER_RE.lastIndex = 0;
    while ((m = LIBGCC_HELPER_RE.exec(t)) !== null) names.add(m[0]);
  }
  if (!names.size) return;
  const list = Array.from(names).sort().join(', ');
  if (compilerConfig.useM) return;   // the helpers would only appear without M, but be safe
  log(`\u26a0\ufe0f This program multiplies or divides, but "Include M extension" is off, ` +
      `so the compiler emitted calls to the libgcc helper(s) ${list} instead of a ` +
      `mul/div instruction. Those helpers are library code that is not part of this ` +
      `program, so assembly will fail on them.`, 'warn');
  log(`   Two ways out: tick "Include M extension" in Settings \u2192 Compiler, or raise the ` +
      `optimisation level. At ${optLevel} the compiler keeps the multiply as a call; from ` +
      `-O1 upwards it will often replace a multiply or divide by a constant with shifts ` +
      `and adds, and the helper call disappears. That is why the same program can ` +
      `assemble at -Os and fail at -O0.`, 'warn');
  setStatus(`\u26a0\ufe0f Multiply/divide without the M extension \u2014 ${list} cannot be resolved`, 'warn');
}

let compilationGeneration = 0;
let compilationController: AbortController | null = null;

// An edit, reset, mode/settings change or newer compile invalidates all
// pending results, including fetch implementations that ignore abort().
export function cancelCCompilation() {
  compilationGeneration++;
  compilationController?.abort();
  compilationController = null;
}

export async function compileAndAssembleC(cSourceText?: string) {
  cancelCCompilation();
  const generation = compilationGeneration;
  const fingerprint = () => JSON.stringify([editor.value, editorState.language, compilerConfig, layout]);
  const startedWith = fingerprint();
  const isCurrent = () => generation === compilationGeneration && fingerprint() === startedWith;
  const source = (typeof cSourceText === 'string') ? cSourceText : editor.value;
  if (!source.trim()) {
    log('No C code to compile.', 'error');
    setStatus('Error: No C code in editor', 'error');
    return null;
  }

  const { compiler: compilerId, opt: optLevel, archFlags } = compilerConfig;

  setStatus(`Compiling C with Godbolt (${compilerId}, ${optLevel})...`, 'info');
  log(`Compiling C code via Godbolt Compiler Explorer (${compilerId}, ${optLevel}, ${archFlags})...`, 'info');

  let godboltData: GodboltResponse | null = null;

  // 1. Try Live Godbolt API request
  if (typeof fetch === 'function') {
    try {
      const body = {
        source: source,
        options: {
          userArguments: `${archFlags} ${optLevel} -fno-pic -fno-pie`,
          filters: {
            binary: false,
            commentOnly: true,
            demangle: true,
            directives: false,
            labels: true,
            libraryCode: false,
            trim: false
          }
        }
      };

      const controller = compilationController = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      const timeoutId = controller ? setTimeout(() => controller.abort(), 12000) : null;
      try {
        const resp = await fetch(`https://godbolt.org/api/compiler/${compilerId}/compile`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
          },
          body: JSON.stringify(body),
          signal: controller ? controller.signal : undefined
        });
        if (resp && resp.ok) {
          godboltData = await resp.json() as GodboltResponse;
        } else if (resp && isCurrent()) {
          log(`Godbolt HTTP ${resp.status} status.`, 'warn');
        }
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
        if (compilationController === controller) compilationController = null;
      }
    } catch (err) {
      if (isCurrent()) log(`Godbolt connection notice: ${(err as Error).name === 'AbortError' ? 'timeout' : errorMessage(err)}`, 'info');
    }
  }

  // No global state, status or compiler fallback from a stale request may
  // replace what a newer action put on screen. The rest is synchronous.
  if (!isCurrent()) return null;

  // 2. Fall back to a response injected by the test harness, so the
  // suites can exercise C mode without reaching the network. jsdom has no
  // fetch, so this is the only path they ever take. It may be a single
  // response, or a function of the source for a harness that compiles
  // more than one program in the same window.
  if (!godboltData || !godboltData.asm) {
    const injected = window.__mockGodboltResponse;
    if (typeof injected === 'function') godboltData = injected(source);
    else if (injected) godboltData = injected;
  }

  if (!godboltData || !godboltData.asm) {
    const errMsg = 'C compilation needs the network: the Godbolt Compiler Explorer API was not reachable. Check your internet connection and try again, or switch to Assembly mode, which compiles entirely in the browser.';
    log(errMsg, 'error');
    setStatus('C compilation failed — Godbolt unreachable. See the console.', 'error');
    program.assembled = false;
    viewEffects.updateToolbarButtonStates();
    return null;
  }

  // Check if compiler reported errors
  if (godboltData.code !== 0 && (!godboltData.asm || godboltData.asm.length === 0)) {
    let errText = '';
    if (godboltData.stderr && Array.isArray(godboltData.stderr)) {
      errText = godboltData.stderr.map(e => e.text).join('\n');
    } else if (godboltData.buildResult && godboltData.buildResult.stderr) {
      errText = godboltData.buildResult.stderr.map(e => e.text).join('\n');
    }
    log(`C Compilation Errors:\n${errText || 'Non-zero exit code from compiler'}`, 'error');
    setStatus('C Compilation Failed — see console log', 'error');
    program.assembled = false;
    viewEffects.updateToolbarButtonStates();
    return null;
  }

  // With the M extension off there is no mul/div instruction, so the
  // compiler calls a libgcc helper instead - a function that is not part
  // of this program and never will be. Say so here, while the setting
  // that caused it is still the obvious thing to change, rather than
  // leaving it to surface as an unresolved symbol during assembly.
  warnAboutLibgccHelpers(godboltData.asm, optLevel);

  // Calculate effective stack pointer: if data symbols or arrays extend beyond layout.stackBase,
  // dynamically elevate stack pointer so the stack frame never collides with global/static data.
  let estimatedDataBytes = 0;
  let currentSection = 'text';
  for (const item of (godboltData.asm || [])) {
    const t = (item.text || '').trim();
    if (!t || t.startsWith('#') || t.startsWith('//')) continue;
    const toks = t.split(/\s+/);
    const first = toks[0];
    const mn = first.toLowerCase();
    if (mn === '.text') { currentSection = 'text'; continue; }
    if (DATA_SECTION_DIRECTIVES.has(mn)) { currentSection = 'data'; continue; }
    if (mn === '.section') { currentSection = setSection(toks[1]) || 'ignore'; continue; }
    if (currentSection === 'data') {
      if (mn === '.zero' || mn === '.space') {
        const n = parseImm(toks[1]);
        if (n > 0) estimatedDataBytes += n;
      } else if (DATA_DIRECTIVE_WIDTH[mn]) {
        const count = t.slice(first.length).split(',').filter(s => s.trim().length > 0).length;
        estimatedDataBytes += count * DATA_DIRECTIVE_WIDTH[mn];
      } else if (mn === '.ascii' || mn === '.asciz' || mn === '.asciiz' || mn === '.string') {
        const qIdx = t.search(/["']/);
        const strContent = (qIdx >= 0) ? t.slice(qIdx) : '';
        estimatedDataBytes += parseStringLiteral(strContent).length + (mn === '.ascii' ? 0 : 1);
      }
    }
  }

  let effectiveStack = layout.stackBase >>> 0;
  const dataEnd = (layout.dataBase + estimatedDataBytes) >>> 0;
  if (dataEnd > effectiveStack || estimatedDataBytes > layout.dataSize) {
    effectiveStack = Math.max(effectiveStack, ((dataEnd + 0x2000 + 0xFFF) & ~0xFFF) >>> 0);
    log(`⚠️ Data is ${estimatedDataBytes} bytes, over the ${layout.dataSize}-byte Data segment. ` +
        `The startup stack pointer was moved to 0x${effectiveStack.toString(16)} so the stack ` +
        `clears it. On hardware the segment size is fixed — raise "Data (.data) size" in ` +
        `Settings → Linker, and DMEM_DEPTH_BITS in Wrapper, to match.`, 'warn');
    setStatus(`Data section is ${estimatedDataBytes} bytes — stack moved to ` +
      `0x${effectiveStack.toString(16)}. See the console.`, 'warn');
  }

  // Prepend CRT0 baremetal startup shim: sets sp = effectiveStack, jumps to main().
  // main() is never expected to return (every example is `while (1) { ... }`), so
  // this jumps rather than calls - no return address is set up in the usual sense.
  // ra is still seeded with __halt's address first, so an accidental `ret` out of
  // main lands on the trap below instead of whatever ra's reset value points at.
  // The trap itself is appended after ALL of the compiled program (not before it,
  // as a plain `call` fallback would sit) so PC running off the end of the real
  // program - for any reason - lands on a defined infinite loop instead of running
  // into unmapped memory beyond the assembled code.
  const startup: GodboltAsmLine[] = [
    { text: '.text', source: null },
    { text: '.globl _start', source: null },
    { text: '_start:', source: null },
    { text: `    li sp, 0x${(effectiveStack >>> 0).toString(16)}`, source: null },
    { text: '    la ra, __halt', source: null },
    { text: '    j main', source: null }
  ];

  const haltTrap: GodboltAsmLine[] = [
    { text: '.text', source: null },
    { text: '__halt:', source: null },
    { text: '    j __halt', source: null }
  ];

  const combinedItems = [...startup, ...godboltData.asm, ...haltTrap];
  const asmText = combinedItems.map(item => item.text).join('\n');
  cProgram.generatedAsm = asmText;

  const mc = assemble(asmText, layout.baseAddress, { language: editorState.language, report: log });
  if (!mc) {
    log('Failed to assemble Godbolt emitted assembly.', 'error');
    setStatus('Assembly Error', 'error');
    program.assembled = false;
    viewEffects.updateToolbarButtonStates();
    return null;
  }

  let hasError = false;
  for (const item of mc) {
    if (item.error) {
      log(`Line ${item.line}: ${item.error}`, 'error');
      hasError = true;
    }
  }
  if (hasError) {
    setStatus('Assembly error in generated code', 'error');
    program.assembled = false;
    viewEffects.updateToolbarButtonStates();
    return null;
  }

  // Build PC -> C Line mapping
  cProgram.pcToLine = new Map();
  cProgram.lineToPcs = new Map();
  cProgram.lineToFirstPc = new Map();
  program.machineCode = mc;

  for (let k = 0; k < mc.length; k++) {
    const item = mc[k];
    const asmLineIdx = item.line - 1;
    if (asmLineIdx >= 0 && asmLineIdx < combinedItems.length) {
      const gItem = combinedItems[asmLineIdx];
      if (gItem && gItem.source && typeof gItem.source.line === 'number') {
        const cLine = gItem.source.line;
        item.cLine = cLine;
        cProgram.pcToLine.set(item.address, cLine);
        let pcs = cProgram.lineToPcs.get(cLine);
        if (!pcs) {
          cProgram.lineToPcs.set(cLine, pcs = []);
          cProgram.lineToFirstPc.set(cLine, item.address);
        }
        pcs.push(item.address);
      }
    }
  }

  editorState.lastAssembledCode = source;
  cProgram.source = source;
  buildCVariableLocations(source, mc);

  loadProgram(mc);
  updateDisassembly();
  updateMemoryView();
  updateMemSubTabs();
  updateStats();
  highlightFirstCLine(mc);

  program.assembled = true;
  run.finished = false;
  resetPeriphFoldState();
  const nInstr = countInstructions(mc);
  log(`Compiled and loaded ${nInstr} RV32 instructions from C source.`, 'success');
  setStatus(`Compiled & Assembled (${nInstr} instructions). Ready to step/run.`, 'success');
  viewEffects.updateToolbarButtonStates();

  return mc;
}

// Only the text segment. Counting every assembled item would count the
// image example's 130 rows of pixel data as instructions too.
export function countInstructions(mc: MachineLine[]) {
  return (mc || []).filter((i) => !i.error && i.bytes && i.address < layout.dataBase).length;
}

// Which libgcc arithmetic helpers the compiled output calls, if any.
export const LIBGCC_HELPER_RE = /\b__(?:mul|div|udiv|mod|umod|muldi|divdi|udivdi|moddi|umoddi)[a-z0-9]*\b/g;
