// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Assembly help text and source-symbol scanning shared by editor views.
import { ABI_NAMES, INSTRUCTIONS, PSEUDO_INSTRUCTIONS } from '../isa/instructions';

// Every register can be written by its ABI name or as x<n> / f<n>, and
// each spelling gets an entry, so they are generated from one table.
export const INT_REG_DESC = [
    'Constant Zero (Hardware hardwired to 0)',
    'Return Address (Caller-saved)',
    'Stack Pointer (Callee-saved)',
    'Global Pointer',
    'Thread Pointer',
    'Temporary 0 / Alternate Link (Caller-saved)',
    'Temporary 1 (Caller-saved)',
    'Temporary 2 (Caller-saved)',
    'Saved Register 0 / Frame Pointer (Callee-saved)',
    'Saved Register 1 (Callee-saved)',
    'Function Arg 0 / Return Value 0 (Caller-saved)',
    'Function Arg 1 / Return Value 1 (Caller-saved)',
    'Function Arg 2 (Caller-saved)',
    'Function Arg 3 (Caller-saved)',
    'Function Arg 4 (Caller-saved)',
    'Function Arg 5 (Caller-saved)',
    'Function Arg 6 (Caller-saved)',
    'Function Arg 7 / Syscall Number (Caller-saved)',
    'Saved Register 2 (Callee-saved)',
    'Saved Register 3 (Callee-saved)',
    'Saved Register 4 (Callee-saved)',
    'Saved Register 5 (Callee-saved)',
    'Saved Register 6 (Callee-saved)',
    'Saved Register 7 (Callee-saved)',
    'Saved Register 8 (Callee-saved)',
    'Saved Register 9 (Callee-saved)',
    'Saved Register 10 (Callee-saved)',
    'Saved Register 11 (Callee-saved)',
    'Temporary Register 3 (Caller-saved)',
    'Temporary Register 4 (Caller-saved)',
    'Temporary Register 5 (Caller-saved)',
    'Temporary Register 6 (Caller-saved)'
];

export function fpRegDesc(i: number) {
  if (i < 8) return 'FP Temporary ' + i;
  if (i < 10) return 'FP Saved Register ' + (i - 8);
  if (i < 12) return 'FP Argument ' + (i - 10) + ' / Return ' + (i - 10);
  if (i < 18) return 'FP Argument ' + (i - 10);
  if (i < 28) return 'FP Saved Register ' + (i - 16);
  return 'FP Temporary ' + (i - 20);
}

export const FP_ABI_NAMES = [
  'ft0', 'ft1', 'ft2', 'ft3', 'ft4', 'ft5', 'ft6', 'ft7', 'fs0', 'fs1',
  'fa0', 'fa1', 'fa2', 'fa3', 'fa4', 'fa5', 'fa6', 'fa7',
  'fs2', 'fs3', 'fs4', 'fs5', 'fs6', 'fs7', 'fs8', 'fs9', 'fs10', 'fs11',
  'ft8', 'ft9', 'ft10', 'ft11'];

export function registerDocs() {
  const out: { name: string; type: string; format: string; desc: string; meta: string; }[] = [];
  const abiLabel = (i: number) => (i === 8 ? 's0/fp' : ABI_NAMES[i]);
  ABI_NAMES.forEach((abi, i) => {
    out.push({ name: abi, type: 'register', format: `${i === 8 ? 's0 / fp' : abi} (x${i})`,
               desc: INT_REG_DESC[i], meta: `ABI Register x${i}` });
    if (i === 8) out.push({ name: 'fp', type: 'register', format: 'fp (x8)',
                            desc: 'Frame Pointer / Saved Register 0 (Callee-saved)', meta: 'ABI Register x8' });
  });
  ABI_NAMES.forEach((abi, i) => {
    out.push({ name: 'x' + i, type: 'register', format: `x${i} (${abiLabel(i)})`,
               desc: INT_REG_DESC[i], meta: `Hardware Register x${i}` });
  });
  FP_ABI_NAMES.forEach((abi, i) => {
    out.push({ name: abi, type: 'register', format: `${abi} (f${i})`, desc: fpRegDesc(i), meta: `FP Register f${i}` });
  });
  FP_ABI_NAMES.forEach((abi, i) => {
    out.push({ name: 'f' + i, type: 'register', format: `f${i} (${abi})`, desc: fpRegDesc(i), meta: `FP Register f${i}` });
  });
  return out;
}

export const RISCV_AUTOCOMPLETE_DOCS = [
  // --- RV32I Arithmetic & Logical ---
  { name: 'add', type: 'inst', format: 'add rd, rs1, rs2', desc: 'Addition: rd = rs1 + rs2', meta: 'R-Type | Opcode: 0x33, Funct3: 0, Funct7: 0x00' },
  { name: 'addi', type: 'inst', format: 'addi rd, rs1, imm', desc: 'Add Immediate: rd = rs1 + sign_extend(imm12)', meta: 'I-Type | Opcode: 0x13, Funct3: 0' },
  { name: 'sub', type: 'inst', format: 'sub rd, rs1, rs2', desc: 'Subtraction: rd = rs1 - rs2', meta: 'R-Type | Opcode: 0x33, Funct3: 0, Funct7: 0x20' },
  { name: 'lui', type: 'inst', format: 'lui rd, imm20', desc: 'Load Upper Immediate: rd = imm20 << 12', meta: 'U-Type | Opcode: 0x37' },
  { name: 'auipc', type: 'inst', format: 'auipc rd, imm20', desc: 'Add Upper Immediate to PC: rd = PC + (imm20 << 12)', meta: 'U-Type | Opcode: 0x17' },
  { name: 'and', type: 'inst', format: 'and rd, rs1, rs2', desc: 'Bitwise AND: rd = rs1 & rs2', meta: 'R-Type | Opcode: 0x33, Funct3: 7, Funct7: 0x00' },
  { name: 'andi', type: 'inst', format: 'andi rd, rs1, imm', desc: 'Bitwise AND Immediate: rd = rs1 & sign_extend(imm12)', meta: 'I-Type | Opcode: 0x13, Funct3: 7' },
  { name: 'or', type: 'inst', format: 'or rd, rs1, rs2', desc: 'Bitwise OR: rd = rs1 | rs2', meta: 'R-Type | Opcode: 0x33, Funct3: 6, Funct7: 0x00' },
  { name: 'ori', type: 'inst', format: 'ori rd, rs1, imm', desc: 'Bitwise OR Immediate: rd = rs1 | sign_extend(imm12)', meta: 'I-Type | Opcode: 0x13, Funct3: 6' },
  { name: 'xor', type: 'inst', format: 'xor rd, rs1, rs2', desc: 'Bitwise XOR: rd = rs1 ^ rs2', meta: 'R-Type | Opcode: 0x33, Funct3: 4, Funct7: 0x00' },
  { name: 'xori', type: 'inst', format: 'xori rd, rs1, imm', desc: 'Bitwise XOR Immediate: rd = rs1 ^ sign_extend(imm12)', meta: 'I-Type | Opcode: 0x13, Funct3: 4' },
  { name: 'sll', type: 'inst', format: 'sll rd, rs1, rs2', desc: 'Shift Left Logical: rd = rs1 << (rs2 & 0x1F)', meta: 'R-Type | Opcode: 0x33, Funct3: 1, Funct7: 0x00' },
  { name: 'slli', type: 'inst', format: 'slli rd, rs1, shamt', desc: 'Shift Left Logical Immediate: rd = rs1 << shamt', meta: 'I-Type | Opcode: 0x13, Funct3: 1' },
  { name: 'srl', type: 'inst', format: 'srl rd, rs1, rs2', desc: 'Shift Right Logical: rd = (unsigned)rs1 >>> (rs2 & 0x1F)', meta: 'R-Type | Opcode: 0x33, Funct3: 5, Funct7: 0x00' },
  { name: 'srli', type: 'inst', format: 'srli rd, rs1, shamt', desc: 'Shift Right Logical Immediate: rd = (unsigned)rs1 >>> shamt', meta: 'I-Type | Opcode: 0x13, Funct3: 5' },
  { name: 'sra', type: 'inst', format: 'sra rd, rs1, rs2', desc: 'Shift Right Arithmetic: rd = rs1 >> (rs2 & 0x1F)', meta: 'R-Type | Opcode: 0x33, Funct3: 5, Funct7: 0x20' },
  { name: 'srai', type: 'inst', format: 'srai rd, rs1, shamt', desc: 'Shift Right Arithmetic Immediate: rd = rs1 >> shamt', meta: 'I-Type | Opcode: 0x13, Funct3: 5, Funct7: 0x20' },
  { name: 'slt', type: 'inst', format: 'slt rd, rs1, rs2', desc: 'Set Less Than (signed): rd = (rs1 < rs2) ? 1 : 0', meta: 'R-Type | Opcode: 0x33, Funct3: 2, Funct7: 0x00' },
  { name: 'slti', type: 'inst', format: 'slti rd, rs1, imm', desc: 'Set Less Than Immediate (signed): rd = (rs1 < imm) ? 1 : 0', meta: 'I-Type | Opcode: 0x13, Funct3: 2' },
  { name: 'sltu', type: 'inst', format: 'sltu rd, rs1, rs2', desc: 'Set Less Than Unsigned: rd = (unsigned)rs1 < (unsigned)rs2 ? 1 : 0', meta: 'R-Type | Opcode: 0x33, Funct3: 3, Funct7: 0x00' },
  { name: 'sltiu', type: 'inst', format: 'sltiu rd, rs1, imm', desc: 'Set Less Than Unsigned Immediate: rd = (unsigned)rs1 < (unsigned)imm ? 1 : 0', meta: 'I-Type | Opcode: 0x13, Funct3: 3' },

  // --- RV32I Loads & Stores (Native & Pseudo) ---
  { name: 'lb', type: 'inst', format: 'lb rd, offset(rs1) | lb rd, symbol', desc: 'Load Byte (signed): rd = sign_extend(M[rs1 + offset][7:0]) (Pseudo: loads from symbol address via auipc + lb)', meta: 'I-Type / Pseudo | Opcode: 0x03, Funct3: 0' },
  { name: 'lbu', type: 'inst', format: 'lbu rd, offset(rs1) | lbu rd, symbol', desc: 'Load Byte Unsigned: rd = zero_extend(M[rs1 + offset][7:0]) (Pseudo: loads from symbol address via auipc + lbu)', meta: 'I-Type / Pseudo | Opcode: 0x03, Funct3: 4' },
  { name: 'lh', type: 'inst', format: 'lh rd, offset(rs1) | lh rd, symbol', desc: 'Load Halfword (signed): rd = sign_extend(M[rs1 + offset][15:0]) (Pseudo: loads from symbol address via auipc + lh)', meta: 'I-Type / Pseudo | Opcode: 0x03, Funct3: 1' },
  { name: 'lhu', type: 'inst', format: 'lhu rd, offset(rs1) | lhu rd, symbol', desc: 'Load Halfword Unsigned: rd = zero_extend(M[rs1 + offset][15:0]) (Pseudo: loads from symbol address via auipc + lhu)', meta: 'I-Type / Pseudo | Opcode: 0x03, Funct3: 5' },
  { name: 'lw', type: 'inst', format: 'lw rd, offset(rs1) | lw rd, symbol', desc: 'Load Word: rd = M[rs1 + offset][31:0] (Pseudo: loads 32-bit word from symbol address via auipc + lw)', meta: 'I-Type / Pseudo | Opcode: 0x03, Funct3: 2' },
  { name: 'sb', type: 'inst', format: 'sb rs2, offset(rs1) | sb rs2, symbol[, rt]', desc: 'Store Byte: M[rs1 + offset][7:0] = rs2[7:0] (Pseudo: stores byte to symbol address via auipc + sb)', meta: 'S-Type / Pseudo | Opcode: 0x23, Funct3: 0' },
  { name: 'sh', type: 'inst', format: 'sh rs2, offset(rs1) | sh rs2, symbol[, rt]', desc: 'Store Halfword: M[rs1 + offset][15:0] = rs2[15:0] (Pseudo: stores halfword to symbol address via auipc + sh)', meta: 'S-Type / Pseudo | Opcode: 0x23, Funct3: 1' },
  { name: 'sw', type: 'inst', format: 'sw rs2, offset(rs1) | sw rs2, symbol[, rt]', desc: 'Store Word: M[rs1 + offset][31:0] = rs2[31:0] (Pseudo: stores 32-bit word to symbol address via auipc + sw)', meta: 'S-Type / Pseudo | Opcode: 0x23, Funct3: 2' },

  // --- RV32I Branches & Jumps ---
  { name: 'beq', type: 'inst', format: 'beq rs1, rs2, label', desc: 'Branch if Equal: if (rs1 == rs2) PC += offset', meta: 'B-Type | Opcode: 0x63, Funct3: 0' },
  { name: 'bne', type: 'inst', format: 'bne rs1, rs2, label', desc: 'Branch if Not Equal: if (rs1 != rs2) PC += offset', meta: 'B-Type | Opcode: 0x63, Funct3: 1' },
  { name: 'blt', type: 'inst', format: 'blt rs1, rs2, label', desc: 'Branch if Less Than (signed): if (rs1 < rs2) PC += offset', meta: 'B-Type | Opcode: 0x63, Funct3: 4' },
  { name: 'bge', type: 'inst', format: 'bge rs1, rs2, label', desc: 'Branch if Greater or Equal (signed): if (rs1 >= rs2) PC += offset', meta: 'B-Type | Opcode: 0x63, Funct3: 5' },
  { name: 'bltu', type: 'inst', format: 'bltu rs1, rs2, label', desc: 'Branch if Less Than Unsigned: if ((unsigned)rs1 < (unsigned)rs2) PC += offset', meta: 'B-Type | Opcode: 0x63, Funct3: 6' },
  { name: 'bgeu', type: 'inst', format: 'bgeu rs1, rs2, label', desc: 'Branch if Greater or Equal Unsigned: if ((unsigned)rs1 >= (unsigned)rs2) PC += offset', meta: 'B-Type | Opcode: 0x63, Funct3: 7' },
  { name: 'jal', type: 'inst', format: 'jal rd, label', desc: 'Jump and Link: rd = PC + 4; PC += offset', meta: 'J-Type | Opcode: 0x6F' },
  { name: 'jalr', type: 'inst', format: 'jalr rd, offset(rs1)', desc: 'Jump and Link Register: rd = PC + 4; PC = (rs1 + offset) & ~1', meta: 'I-Type | Opcode: 0x67, Funct3: 0' },

  // --- Environment & System ---
  { name: 'ecall', type: 'inst', format: 'ecall', desc: 'Environment Call: Invokes OS / RARS Syscall (a7 = service ID)', meta: 'I-Type | Opcode: 0x73 | RARS Syscalls: 1=print_int, 4=print_str, 10=exit, 34=print_hex' },
  { name: 'ebreak', type: 'inst', format: 'ebreak', desc: 'Environment Breakpoint: Triggers debugger halt', meta: 'I-Type | Opcode: 0x73' },
  { name: 'fence', type: 'inst', format: 'fence', desc: 'Device / Memory Barrier Fence', meta: 'I-Type | Opcode: 0x0F' },

  // --- RV32M Standard Extension (Multiply / Divide) ---
  { name: 'mul', type: 'inst', format: 'mul rd, rs1, rs2', desc: 'Multiply (lower 32-bits): rd = (rs1 * rs2)[31:0]', meta: 'RV32M | Opcode: 0x33, Funct7: 0x01, Funct3: 0' },
  { name: 'mulh', type: 'inst', format: 'mulh rd, rs1, rs2', desc: 'Multiply High Signed: rd = (rs1 * rs2)[63:32]', meta: 'RV32M | Opcode: 0x33, Funct7: 0x01, Funct3: 1' },
  { name: 'mulhsu', type: 'inst', format: 'mulhsu rd, rs1, rs2', desc: 'Multiply High Signed x Unsigned: rd = (signed rs1 * unsigned rs2)[63:32]', meta: 'RV32M | Opcode: 0x33, Funct7: 0x01, Funct3: 2' },
  { name: 'mulhu', type: 'inst', format: 'mulhu rd, rs1, rs2', desc: 'Multiply High Unsigned: rd = (unsigned rs1 * unsigned rs2)[63:32]', meta: 'RV32M | Opcode: 0x33, Funct7: 0x01, Funct3: 3' },
  { name: 'div', type: 'inst', format: 'div rd, rs1, rs2', desc: 'Division (signed): rd = rs1 / rs2', meta: 'RV32M | Opcode: 0x33, Funct7: 0x01, Funct3: 4' },
  { name: 'divu', type: 'inst', format: 'divu rd, rs1, rs2', desc: 'Division Unsigned: rd = (unsigned)rs1 / (unsigned)rs2', meta: 'RV32M | Opcode: 0x33, Funct7: 0x01, Funct3: 5' },
  { name: 'rem', type: 'inst', format: 'rem rd, rs1, rs2', desc: 'Remainder (signed): rd = rs1 % rs2', meta: 'RV32M | Opcode: 0x33, Funct7: 0x01, Funct3: 6' },
  { name: 'remu', type: 'inst', format: 'remu rd, rs1, rs2', desc: 'Remainder Unsigned: rd = (unsigned)rs1 % (unsigned)rs2', meta: 'RV32M | Opcode: 0x33, Funct7: 0x01, Funct3: 7' },

  // --- Pseudo-Instructions ---
  { name: 'li', type: 'pseudo', format: 'li rd, immediate', desc: 'Load Immediate: Loads 32-bit constant into rd (expands to addi / lui+addi)', meta: 'Pseudo-instruction -> addi or lui + addi' },
  { name: 'la', type: 'pseudo', format: 'la rd, label', desc: 'Load Address: Loads memory address of symbol/label into rd (auipc + addi)', meta: 'Pseudo-instruction -> auipc + addi' },
  { name: 'lla', type: 'pseudo', format: 'lla rd, label', desc: 'Load Local Address: Loads position-independent PC-relative address of symbol into rd', meta: 'Pseudo-instruction -> auipc + addi' },
  { name: 'lga', type: 'pseudo', format: 'lga rd, label', desc: 'Load Global Address: Loads global address of symbol into rd', meta: 'Pseudo-instruction -> auipc + addi' },
  { name: 'mv', type: 'pseudo', format: 'mv rd, rs', desc: 'Move Register: Copies rs into rd (addi rd, rs, 0)', meta: 'Pseudo-instruction -> addi rd, rs, 0' },
  { name: 'not', type: 'pseudo', format: 'not rd, rs', desc: 'Bitwise NOT: rd = ~rs (xori rd, rs, -1)', meta: 'Pseudo-instruction -> xori rd, rs, -1' },
  { name: 'neg', type: 'pseudo', format: 'neg rd, rs', desc: 'Negate (two\'s complement): rd = -rs (sub rd, x0, rs)', meta: 'Pseudo-instruction -> sub rd, x0, rs' },
  { name: 'negw', type: 'pseudo', format: 'negw rd, rs', desc: 'Negate Word (64-bit): rd = sext(-rs[31:0]) (subw rd, x0, rs)', meta: 'Pseudo-instruction -> subw rd, x0, rs' },
  { name: 'sext.w', type: 'pseudo', format: 'sext.w rd, rs', desc: 'Sign-extend Word: rd = sext(rs[31:0]) (addiw rd, rs, 0)', meta: 'Pseudo-instruction -> addiw rd, rs, 0' },
  { name: 'nop', type: 'pseudo', format: 'nop', desc: 'No Operation (addi x0, x0, 0)', meta: 'Pseudo-instruction -> addi x0, x0, 0' },
  { name: 'j', type: 'pseudo', format: 'j label', desc: 'Unconditional Jump: PC = label (jal x0, label)', meta: 'Pseudo-instruction -> jal x0, label' },
  { name: 'jr', type: 'pseudo', format: 'jr rs', desc: 'Jump Register: PC = rs (jalr x0, rs, 0)', meta: 'Pseudo-instruction -> jalr x0, rs, 0' },
  { name: 'ret', type: 'pseudo', format: 'ret', desc: 'Return from Subroutine: PC = ra (jalr x0, x1, 0)', meta: 'Pseudo-instruction -> jalr x0, x1, 0' },
  { name: 'call', type: 'pseudo', format: 'call symbol', desc: 'Call Far Subroutine: Link ra and jump to symbol (auipc + jalr)', meta: 'Pseudo-instruction -> auipc x6, hi + jalr x1, x6, lo' },
  { name: 'tail', type: 'pseudo', format: 'tail symbol', desc: 'Tail Call Subroutine: Jump without linking (auipc + jalr)', meta: 'Pseudo-instruction -> auipc x6, hi + jalr x0, x6, lo' },
  { name: 'beqz', type: 'pseudo', format: 'beqz rs, label', desc: 'Branch if Zero: if (rs == 0) PC = label (beq rs, x0, label)', meta: 'Pseudo-instruction -> beq rs, x0, label' },
  { name: 'bnez', type: 'pseudo', format: 'bnez rs, label', desc: 'Branch if Not Zero: if (rs != 0) PC = label (bne rs, x0, label)', meta: 'Pseudo-instruction -> bne rs, x0, label' },
  { name: 'blez', type: 'pseudo', format: 'blez rs, label', desc: 'Branch if <= Zero: if (rs <= 0) PC = label (bge x0, rs, label)', meta: 'Pseudo-instruction -> bge x0, rs, label' },
  { name: 'bgez', type: 'pseudo', format: 'bgez rs, label', desc: 'Branch if >= Zero: if (rs >= 0) PC = label (bge rs, x0, label)', meta: 'Pseudo-instruction -> bge rs, x0, label' },
  { name: 'bltz', type: 'pseudo', format: 'bltz rs, label', desc: 'Branch if < Zero: if (rs < 0) PC = label (blt rs, x0, label)', meta: 'Pseudo-instruction -> blt rs, x0, label' },
  { name: 'bgtz', type: 'pseudo', format: 'bgtz rs, label', desc: 'Branch if > Zero: if (rs > 0) PC = label (blt x0, rs, label)', meta: 'Pseudo-instruction -> blt x0, rs, label' },
  { name: 'bgt', type: 'pseudo', format: 'bgt rs1, rs2, label', desc: 'Branch if Greater Than (signed): if (rs1 > rs2) PC = label (blt rs2, rs1, label)', meta: 'Pseudo-instruction -> blt rs2, rs1, label' },
  { name: 'ble', type: 'pseudo', format: 'ble rs1, rs2, label', desc: 'Branch if Less or Equal (signed): if (rs1 <= rs2) PC = label (bge rs2, rs1, label)', meta: 'Pseudo-instruction -> bge rs2, rs1, label' },
  { name: 'bgtu', type: 'pseudo', format: 'bgtu rs1, rs2, label', desc: 'Branch if Greater Than Unsigned: if (rs1 > rs2) PC = label', meta: 'Pseudo-instruction -> bltu rs2, rs1, label' },
  { name: 'bleu', type: 'pseudo', format: 'bleu rs1, rs2, label', desc: 'Branch if Less or Equal Unsigned: if (rs1 <= rs2) PC = label', meta: 'Pseudo-instruction -> bgeu rs2, rs1, label' },
  { name: 'seqz', type: 'pseudo', format: 'seqz rd, rs', desc: 'Set if Equal to Zero: rd = (rs == 0) ? 1 : 0', meta: 'Pseudo-instruction -> sltiu rd, rs, 1' },
  { name: 'snez', type: 'pseudo', format: 'snez rd, rs', desc: 'Set if Not Equal to Zero: rd = (rs != 0) ? 1 : 0', meta: 'Pseudo-instruction -> sltu rd, x0, rs' },
  { name: 'sltz', type: 'pseudo', format: 'sltz rd, rs', desc: 'Set if < Zero: rd = (rs < 0) ? 1 : 0', meta: 'Pseudo-instruction -> slt rd, rs, x0' },
  { name: 'sgtz', type: 'pseudo', format: 'sgtz rd, rs', desc: 'Set if > Zero: rd = (rs > 0) ? 1 : 0', meta: 'Pseudo-instruction -> slt rd, x0, rs' },
  { name: 'fmv.s', type: 'pseudo', format: 'fmv.s frd, frs', desc: 'Move Single Float: Copies frs to frd (fsgnj.s frd, frs, frs)', meta: 'Pseudo-instruction -> fsgnj.s frd, frs, frs' },
  { name: 'fneg.s', type: 'pseudo', format: 'fneg.s frd, frs', desc: 'Negate Single Float: frd = -frs (fsgnjn.s frd, frs, frs)', meta: 'Pseudo-instruction -> fsgnjn.s frd, frs, frs' },
  { name: 'fabs.s', type: 'pseudo', format: 'fabs.s frd, frs', desc: 'Absolute Single Float: frd = |frs| (fsgnjx.s frd, frs, frs)', meta: 'Pseudo-instruction -> fsgnjx.s frd, frs, frs' },
  { name: 'fmv.d', type: 'pseudo', format: 'fmv.d frd, frs', desc: 'Move Double Float: Copies frs to frd (fsgnj.d frd, frs, frs)', meta: 'Pseudo-instruction -> fsgnj.d frd, frs, frs' },
  { name: 'fneg.d', type: 'pseudo', format: 'fneg.d frd, frs', desc: 'Negate Double Float: frd = -frs (fsgnjn.d frd, frs, frs)', meta: 'Pseudo-instruction -> fsgnjn.d frd, frs, frs' },
  { name: 'fabs.d', type: 'pseudo', format: 'fabs.d frd, frs', desc: 'Absolute Double Float: frd = |frs| (fsgnjx.d frd, frs, frs)', meta: 'Pseudo-instruction -> fsgnjx.d frd, frs, frs' },

  // --- Assembler Directives ---
  { name: '.text', type: 'directive', format: '.text', desc: 'Text Section: what follows goes in the code segment (Settings \u2192 Linker sets its base, 0x00400000 by default)', meta: 'Assembler Directive' },
  { name: '.data', type: 'directive', format: '.data', desc: 'Data Section: what follows goes in the data segment (Settings \u2192 Linker sets its base, 0x10010000 by default)', meta: 'Assembler Directive' },
  { name: '.word', type: 'directive', format: '.word val1, val2, ...', desc: 'Store 32-bit Words: Allocates 4 bytes per integer', meta: 'Assembler Directive' },
  { name: '.half', type: 'directive', format: '.half val1, val2, ...', desc: 'Store 16-bit Halfwords: Allocates 2 bytes per integer', meta: 'Assembler Directive' },
  { name: '.byte', type: 'directive', format: '.byte val1, val2, ...', desc: 'Store 8-bit Bytes: Allocates 1 byte per value', meta: 'Assembler Directive' },
  { name: '.dword', type: 'directive', format: '.dword val1, val2, ...', desc: 'Store 64-bit Doublewords: Allocates 8 bytes per value', meta: 'Assembler Directive' },
  { name: '.asciiz', type: 'directive', format: '.asciiz "string"', desc: 'Store Null-Terminated ASCII String', meta: 'Assembler Directive' },
  { name: '.ascii', type: 'directive', format: '.ascii "string"', desc: 'Store ASCII String (without trailing null terminator)', meta: 'Assembler Directive' },
  { name: '.string', type: 'directive', format: '.string "string"', desc: 'Store Null-Terminated String (synonym of .asciiz)', meta: 'Assembler Directive' },
  { name: '.space', type: 'directive', format: '.space bytes', desc: 'Reserve Uninitialized Bytes: Allocates N zero bytes', meta: 'Assembler Directive' },
  { name: '.align', type: 'directive', format: '.align n', desc: 'Align Location Counter to 2^n bytes boundary', meta: 'Assembler Directive' },
  { name: '.equ', type: 'directive', format: '.equ SYMBOL, value', desc: 'Equate Constant: Defines symbolic constant for immediate/address', meta: 'Assembler Directive' },
  { name: '.set', type: 'directive', format: '.set SYMBOL, value', desc: 'Set Constant: Defines symbolic constant (synonym of .equ)', meta: 'Assembler Directive' },
  { name: '.globl', type: 'directive', format: '.globl symbol', desc: 'Declare Global Symbol (e.g. .globl main)', meta: 'Assembler Directive' },
  { name: '.global', type: 'directive', format: '.global symbol', desc: 'Declare Global Symbol (synonym of .globl)', meta: 'Assembler Directive' },

  ...registerDocs()
];

export function getAssemblyLineContext(currentLine: string) {
  // Strip comments
  let codeOnly = currentLine.split('#')[0];

  // Strip leading label declaration if present (e.g. "main:  sw x" or "loop: addi a0, ")
  const labelMatch = codeOnly.match(/^(\s*[a-zA-Z_]\w*\s*:\s*)(.*)$/);
  if (labelMatch) {
    codeOnly = labelMatch[2];
  }

  // Check if we are typing the mnemonic or already in operands
  const trimmedStart = codeOnly.trimStart();
  if (!trimmedStart) {
    return { context: 'MNEMONIC', activeMnemonic: null, operandIndex: 0 };
  }

  // Extract first word (mnemonic or directive)
  const firstWordMatch = trimmedStart.match(/^([.\w]+)/);
  if (!firstWordMatch) {
    return { context: 'MNEMONIC', activeMnemonic: null, operandIndex: 0 };
  }

  const firstWord = firstWordMatch[1];
  const afterFirstWord = trimmedStart.slice(firstWord.length);

  // If there is no whitespace or delimiter after the first word, we are currently typing that first word (the mnemonic)
  if (!afterFirstWord) {
    return { context: 'MNEMONIC', activeMnemonic: firstWord.toLowerCase(), operandIndex: 0 };
  }

  // If whitespace or punctuation follows, the first word is established as the active mnemonic!
  const commaCount = (afterFirstWord.match(/,/g) || []).length;
  return { context: 'OPERAND', activeMnemonic: firstWord.toLowerCase(), operandIndex: commaCount };
}

// A name the editor offers: a label, register or the like, with its hover text.
export interface EditorSymbol { name: string; type: string; format: string; desc: string; meta: string }

// Hover and completion both ask for this on every event, with the whole
// document, which is usually the same document as last time.
export let editorSymbolsFor: string | null = null, editorSymbolsCache: EditorSymbol[] = [];

export function extractEditorSymbols(code: string) {
  if (code === editorSymbolsFor) return editorSymbolsCache;
  editorSymbolsFor = code;
  editorSymbolsCache = scanEditorSymbols(code);
  return editorSymbolsCache;
}

export function scanEditorSymbols(code: string): EditorSymbol[] {
  const symbols: EditorSymbol[] = [];
  const seen = new Set<string>();
  const lines = code.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const lineNum = i + 1;
    // Strip comments
    const line = rawLine.split('#')[0].trim();
    if (!line) continue;

    // 1. Check for label declarations: label:
    const labelMatch = line.match(/^([a-zA-Z_]\w*)\s*:/);
    if (labelMatch) {
      const name = labelMatch[1];
      const nameLower = name.toLowerCase();
      if (!seen.has(nameLower) && !INSTRUCTIONS[nameLower] && !PSEUDO_INSTRUCTIONS[nameLower]) {
        seen.add(nameLower);
        symbols.push({
          name: name,
          type: 'label',
          format: `${name} (line ${lineNum})`,
          desc: `Declared at line ${lineNum}: "${rawLine.trim()}"`,
          meta: `User-defined code/data label`
        });
      }
    }

    // 2. Check for .equ / .set: .equ SYMBOL, val
    const equMatch = line.match(/^\.(?:equ|set)\s+([a-zA-Z_]\w*)\s*,\s*([^#]+)/i);
    if (equMatch) {
      const name = equMatch[1];
      const val = equMatch[2].trim();
      const nameLower = name.toLowerCase();
      if (!seen.has(nameLower)) {
        seen.add(nameLower);
        symbols.push({
          name: name,
          type: 'equ',
          format: `.equ ${name}, ${val}`,
          desc: `Equate constant defined at line ${lineNum}: ${name} = ${val}`,
          meta: `User-defined equate constant`
        });
      }
    }

    // 3. Direct assignment: SYMBOL = val
    const assignMatch = line.match(/^([a-zA-Z_]\w*)\s*=\s*([^#]+)/);
    if (assignMatch) {
      const name = assignMatch[1];
      const val = assignMatch[2].trim();
      const nameLower = name.toLowerCase();
      if (!seen.has(nameLower)) {
        seen.add(nameLower);
        symbols.push({
          name: name,
          type: 'equ',
          format: `${name} = ${val}`,
          desc: `Constant defined at line ${lineNum}: ${name} = ${val}`,
          meta: `User-defined constant`
        });
      }
    }
  }

  return symbols;
}
