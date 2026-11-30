// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Installs the machine's browser callbacks before execution starts: logging,
// peripheral display updates, input dialogs and source-line lookup.

import { setMachineHost } from '../machine/host';
import { pipeReset } from '../machine/pipeline';
import { log } from './console';
import { sourceLineForPc, uartClockTick } from './execution';
import { notePeripheralUse, refreshPeriphPanel, renderUartTerminal, updateOledCanvas, updatePeripherals } from './peripherals';

// Run once the page has loaded every module (main.ts), in page order.
export function onMachineHostLoad() {
  setMachineHost({
    log: (text, level) => log(text, level),
    peripheralsChanged: () => updatePeripherals(),
    oledChanged: () => updateOledCanvas(),
    uartOutput: () => renderUartTerminal(),
    uartSettingsChanged: () => refreshPeriphPanel(),
    peripheralUsed: reg => notePeripheralUse(reg),
    resetPipeline: () => pipeReset(),
    clockTicked: () => uartClockTick(),
    sourceLine: pc => sourceLineForPc(pc),
    readInput: message => window.prompt(message),
  });
}
