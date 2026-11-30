// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// C source ranges and best-effort stack-local locations from assembly metadata.
import { program, type MachineLine } from '../machine/state';
import { cProgram, type CLocalVar } from './state';

/* ============================================================
   C variable <-> memory location correspondence (best-effort)

   Not real DWARF - Godbolt Compiler Explorer's JSON response doesn't hand us a
   parsed line/location table, and parsing the raw DWARF byte stream it
   embeds as .byte/.uleb128 directives is a project of its own. Instead
   this leans on how clang at -O0 always behaves: every local is spilled
   to a fixed s0-relative stack slot, and that slot's instruction carries
   a .loc pointing at the C source line that produced it (already parsed
   into cLineToPcsMap by compileAndAssembleC). So: find each function's C source range by
   a light regex scan (good enough for the simple, single-line-signature
   style every bundled example uses - not a real C parser), match each
   local's declaration (or, if uninitialized, its first assignment) back
   to the instruction that stores it, and read the stack offset off of
   that instruction's own disassembly text. Parameters are found the
   same way, from the a0.. spill sequence right at function entry.
   ============================================================ */

export function stripCCommentsAndStrings(line: string | string[]) {
  let out = '';
  let i = 0;
  let inBlockComment = false;
  while (i < line.length) {
    if (inBlockComment) {
      const end = line.indexOf('*/', i);
      if (end === -1) { i = line.length; break; }
      out += ' '.repeat(end + 2 - i);
      i = end + 2;
      inBlockComment = false;
      continue;
    }
    const c = line[i];
    if (c === '/' && line[i + 1] === '/') { out += ' '.repeat(line.length - i); break; }
    if (c === '/' && line[i + 1] === '*') { inBlockComment = true; out += '  '; i += 2; continue; }
    if (c === '"' || c === "'") {
      const quote = c;
      let j = i + 1;
      while (j < line.length && line[j] !== quote) { if (line[j] === '\\') j++; j++; }
      j = Math.min(j + 1, line.length);
      out += quote + ' '.repeat(j - i - 1);
      i = j;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

export function buildCVariableLocations(sourceText: string, mc: MachineLine[]) {
  cProgram.functionLocals = new Map();
  if (!sourceText || !mc || !mc.length) return;
  const rawLines = sourceText.split('\n');
  const cleanLines = rawLines.map(stripCCommentsAndStrings);
  const funcs: { name: string; startLine: number; endLine: number; params: string[]; vars: { name: string; declLine: number; kind: 'local' }[] }[] = [];
  const sigRe = /^[ \t]*(?:static\s+|inline\s+)?[A-Za-z_][\w\s\*]*?\b(\w+)\s*\(([^;{}]*)\)\s*\{?\s*$/;
  const NOT_FUNCS = new Set(['if', 'for', 'while', 'switch', 'return', 'sizeof', 'else']);
  for (let i = 0; i < cleanLines.length; i++) {
    const line = cleanLines[i];
    if (/;\s*$/.test(line)) continue; // prototype, not a definition
    const m = line.match(sigRe);
    if (!m || NOT_FUNCS.has(m[1])) continue;
    let braceLine = line.includes('{') ? i : -1;
    for (let j = i + 1; braceLine === -1 && j < Math.min(cleanLines.length, i + 3); j++) {
      if (cleanLines[j].includes('{')) braceLine = j;
    }
    if (braceLine === -1) continue;
    let depth = 0, endLine = -1;
    for (let j = braceLine; j < cleanLines.length && endLine === -1; j++) {
      for (const ch of cleanLines[j]) {
        if (ch === '{') depth++;
        else if (ch === '}') { depth--; if (depth === 0) { endLine = j; break; } }
      }
    }
    if (endLine === -1) continue;
    const params: string[] = [];
    const paramsRaw = m[2].trim();
    if (paramsRaw && paramsRaw !== 'void') {
      paramsRaw.split(',').forEach((p) => {
        const pm = p.trim().match(/(\w+)\s*$/);
        if (pm) params.push(pm[1]);
      });
    }
    funcs.push({ name: m[1], startLine: braceLine + 2, endLine: endLine + 1, params, vars: [] });
  }

  const DECL_RE = /\b(?:const\s+|volatile\s+|static\s+|unsigned\s+|signed\s+)*(?:void|char|short|int|long|float|double|_Bool|[A-Za-z_]\w*_t)\b[\s\*]*(\w+)\s*(?:=|;|,|\))/;
  funcs.forEach(fn => {
    const seen = new Set(fn.params);
    for (let ln = fn.startLine; ln <= fn.endLine; ln++) {
      const text = cleanLines[ln - 1];
      if (text === undefined) continue;
      const dm = text.match(DECL_RE);
      if (dm && !seen.has(dm[1])) {
        seen.add(dm[1]);
        fn.vars.push({ name: dm[1], declLine: ln, kind: 'local' });
      }
    }
  });

  // Resolve each function's address range from `labels` (set by assemble()).
  const withAddr = funcs
    .map(fn => ({ fn, addr: ((program.labels[fn.name] !== undefined)) ? program.labels[fn.name] >>> 0 : null }))
    .filter((x): x is { fn: typeof x.fn; addr: number } => x.addr !== null)
    .sort((a, b) => a.addr - b.addr);
  const haltAddr = ((program.labels['__halt'] !== undefined)) ? program.labels['__halt'] >>> 0 : null;

  withAddr.forEach((entry, idx) => {
    const { fn, addr } = entry;
    const endAddr = (idx + 1 < withAddr.length) ? withAddr[idx + 1].addr : (haltAddr !== null ? haltAddr : 0xFFFFFFFF);

    // Parameters: scan the first ~20 instructions of the function for the
    // a0.. spill sequence (`sw aN, OFF(s0)`), in register order. Also find
    // where s0 itself gets set up - reading s0-relative addresses before
    // that point (regs[8] is still whatever the previous frame left it at)
    // produces addresses that look like garbage.
    const paramOffsets: number[] = [];
    let framePtrAddr: number | null = null;
    const inRange = mc.filter((it) => it.address >= addr && it.address < endAddr).slice(0, 20);
    inRange.forEach((it) => {
      if (framePtrAddr === null && /^\s*addi\s+s0\s*,\s*sp\s*,/.test(it.text || '')) {
        framePtrAddr = it.address;
      }
      const pm = /^\s*sw\s+a(\d+)\s*,\s*(-?\d+)\(s0\)/.exec(it.text || '');
      if (pm) {
        const argIdx = parseInt(pm[1], 10);
        if (paramOffsets[argIdx] === undefined) paramOffsets[argIdx] = parseInt(pm[2], 10);
      }
    });

    const vars: CLocalVar[] = [];
    fn.params.forEach((pname, i) => {
      if (paramOffsets[i] !== undefined) vars.push({ name: pname, offset: paramOffsets[i], kind: 'param' });
    });

    const findStoreOffset = (cLine: number) => {
      const pcs = cProgram.lineToPcs.get(cLine);
      if (!pcs) return null;
      for (const p of pcs) {
        const item = mc.find((it) => it.address === p);
        if (!item || !item.text) continue;
        const sm = /\bs[bhw]\s+[^,]+,\s*(-?\d+)\((s0|sp)\)/.exec(item.text || '');
        if (sm) return parseInt(sm[1], 10);
      }
      return null;
    };

    fn.vars.forEach(v => {
      let off = findStoreOffset(v.declLine);
      if (off === null) {
        // No initializer on the declaration line itself - fall back to
        // this variable's first assignment further down in the function.
        const assignRe = new RegExp('\\b' + v.name + '\\s*=[^=]');
        for (let ln = v.declLine + 1; ln <= fn.endLine && off === null; ln++) {
          const text = cleanLines[ln - 1];
          if (text !== undefined && assignRe.test(text)) off = findStoreOffset(ln);
        }
      }
      if (off !== null) vars.push({ name: v.name, offset: off, kind: v.kind });
    });

    if (vars.length) {
      cProgram.functionLocals.set(fn.name, {
        startAddr: addr, endAddr, startLine: fn.startLine - 1, endLine: fn.endLine,
        framePtrAddr: framePtrAddr !== null ? framePtrAddr : addr, vars
      });
    }
  });
}

export function getCurrentCFunction(pcVal: number) {
  for (const [name, info] of cProgram.functionLocals) {
    if (pcVal >= info.startAddr && pcVal < info.endAddr) return { name, ...info };
  }
  return null;
}

export function getCVarAtSourceLine(cLine: number, varName: string) {
  for (const [, info] of cProgram.functionLocals) {
    if (cLine < info.startLine || cLine > info.endLine) continue;
    const v = info.vars.find(x => x.name === varName);
    if (v) return { ...v, framePtrAddr: info.framePtrAddr };
  }
  return null;
}
