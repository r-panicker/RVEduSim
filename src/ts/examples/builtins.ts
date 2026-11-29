// Inline these public examples at build time so they also work without HTTP.
import assembly from '../../../examples/asm/DIP_to_LED.asm';
import cSource from '../../../examples/c/DIP_to_LED.c';

export const BAKED_ASM_EXAMPLE = assembly;
export const BAKED_C_EXAMPLE = cSource;
