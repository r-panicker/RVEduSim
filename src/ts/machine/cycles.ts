// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Instruction category costs for the multi-cycle functional model.
import { run } from './state';

export function instrCycles(instr32: number) {
  const opcode = instr32 & 0x7F;
  const funct7 = (instr32 >>> 25) & 0x7F;
  switch (opcode) {
    case 0b0000011: case 0b0000111: return run.cycleConfig.load;                    // loads
    case 0b0100011: case 0b0100111: return run.cycleConfig.store;   // stores
    case 0b1100011: return run.cycleConfig.branch;                  // branches
    case 0b1101111: case 0b1100111: return run.cycleConfig.jump;     // jumps
    case 0b0110011: return funct7 === 0b0000001 ? run.cycleConfig.muldiv : run.cycleConfig.basic;
    case 0b1000011: case 0b1000111: case 0b1001011: case 0b1001111:
    case 0b1010011: return run.cycleConfig.fp;                      // FP
    case 0b0101111: return run.cycleConfig.load;                    // atomic ≈ load/store
    case 0b1110011: return run.cycleConfig.system;                  // system / ecall
    default: return run.cycleConfig.basic;
  }
}
