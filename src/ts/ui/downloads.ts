// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

import { downloadTextFile } from './download-file';
// Source, memory-image and HDL artifact downloads.
import { hdlBuild } from '../hdl/state';
import { hdlFindWrapper } from '../hdl/verilog';
import { layout, program, type PlacedLine } from '../machine/state';
import { setStatus } from './console';
import { editor } from './editor-document';
import { editorState } from './editor-state';
import { redrawToolbar, toolbar } from './toolbar-state';
import { hdlDownloadTestbench, hdlDownloadVcd } from './waveform';

// Build a Verilog $readmemh-format dump of code and data memories.
export function buildMemFileText(items: PlacedLine[]) {
  if (!items.length) return '';
  let result = '';
  let lastAddr = -1;
  for (const item of items) {
    const wordCount = Math.max(1, Math.ceil(item.bytes.length / 4));
    for (let w = 0; w < wordCount; w++) {
      const addr = item.address + w * 4;
      if (addr !== lastAddr + 4) {
        // Comment out the @ address directive in Verilog .mem format (relative addressing handled elsewhere)
        result += '// @' + addr.toString(16).padStart(8, '0').toUpperCase() + '\n';
      }
      const b = item.bytes;
      const word = (b[w * 4] || 0) | ((b[w * 4 + 1] || 0) << 8) | ((b[w * 4 + 2] || 0) << 16) | ((b[w * 4 + 3] || 0) << 24);
      result += (word >>> 0).toString(16).padStart(8, '0').toUpperCase() + '\n';
      lastAddr = addr;
    }
  }
  return result;
}

export function segmentItems(isData: boolean) {
  return program.machineCode
    .filter((i): i is PlacedLine => !i.error && !!i.bytes && (i.address >= layout.dataBase) === isData)
    .sort((a, b) => a.address - b.address);
}

export function dumpSegment(isData: boolean) {
  const items = segmentItems(isData);
  const what = isData ? 'data' : 'text';
  if (!items.length) { setStatus(`No ${isData ? 'data' : 'code'} segment loaded`, 'error'); return; }
  const name = isData ? 'AA_DMEM.mem' : 'AA_IROM.mem';
  downloadTextFile(name, buildMemFileText(items));
  setStatus(`Dumped ${what} memory segment to ${name}`, 'success');
}

// Everything the page can hand back as a file. `ready` decides whether the
// entry is offered; picking one saves it and the menu snaps back to its
// label, so it reads as a menu of actions rather than a setting.
export const DOWNLOADS: Record<string, { ready: () => boolean; save: () => void }> = {
  irom: {
    ready: () => segmentItems(false).length > 0,
    save: () => dumpSegment(false)
  },
  dmem: {
    ready: () => segmentItems(true).length > 0,
    save: () => dumpSegment(true)
  },
  tb: {
    ready: () => !!hdlFindWrapper(),
    save: () => hdlDownloadTestbench()
  },
  vcd: {
    ready: () => !!hdlBuild.lastVcd,
    save: () => hdlDownloadVcd()
  }
};

export function refreshDownloadMenu() {
  toolbar.downloads = Object.fromEntries(Object.entries(DOWNLOADS).map(([k, d]) => [k, !!d.ready()]));
  redrawToolbar();
}

export function handleDownloadPick(sel: { value: string; }) {
  const d = DOWNLOADS[sel.value];
  sel.value = '';
  if (d) d.save();
}

export function saveFile() {
  const content = editor.value;
  if (!content.trim()) { setStatus('Editor is empty — nothing to save', 'error'); return; }
  const defaultExt = (editorState.language === 'c') ? '.c' : '.asm';
  let filename = editorState.fileName || ('program' + defaultExt);
  if (!filename.toLowerCase().endsWith('.asm') && !filename.toLowerCase().endsWith('.s') && !filename.toLowerCase().endsWith('.c') && !filename.toLowerCase().endsWith('.h') && !filename.toLowerCase().endsWith('.txt')) {
    filename += defaultExt;
  }
  downloadTextFile(filename, content);
  setStatus(`Saved ${filename}`, 'success');
}
