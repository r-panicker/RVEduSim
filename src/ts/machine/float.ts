// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Exact finite arithmetic for the RISC-V rounding modes. A JS number is
// an exact dyadic n * 2^e; BigInt keeps the discarded bits until the one
// rounding to the destination format. This also avoids double rounding
// in single-precision division and implements a genuinely fused FMA.

interface Dyadic { n: bigint; e: number }
const bits = new DataView(new ArrayBuffer(8));

function unpack(v: number): Dyadic {
  bits.setFloat64(0, v);
  const raw = bits.getBigUint64(0);
  const exponent = Number((raw >> 52n) & 0x7FFn);
  let n = raw & ((1n << 52n) - 1n);
  if (exponent) n |= 1n << 52n;
  if (raw >> 63n) n = -n;
  return { n, e: exponent ? exponent - 1075 : -1074 };
}

const bitLength = (n: bigint) => n.toString(2).length;
const negative = (v: number) => v < 0 || Object.is(v, -0);

export function fpRoundingMode(rm: number) {
  // frm has no CSR writer in this simulator and retains its reset RNE.
  if (rm === 7) return 0;
  if (rm < 0 || rm > 4) throw new Error('Reserved floating-point rounding mode: ' + rm);
  return rm;
}

function sum(a: Dyadic, b: Dyadic): Dyadic {
  const e = Math.min(a.e, b.e);
  return { n: (a.n << BigInt(a.e - e)) + (b.n << BigInt(b.e - e)), e };
}

function zeroSum(a: number, b: number, rm: number) {
  if (a === 0 && b === 0 && negative(a) === negative(b)) return a;
  return rm === 2 ? -0 : 0;
}

function overflow(neg: boolean, double: boolean, rm: number) {
  const max = double ? Number.MAX_VALUE : (2 - 2 ** -23) * 2 ** 127;
  const finite = rm === 1 || (rm === 2 && !neg) || (rm === 3 && neg);
  return (neg ? -1 : 1) * (finite ? max : Infinity);
}

function increment(q: bigint, exact: boolean, midpoint: number, neg: boolean, rm: number) {
  if (exact) return false;
  if (rm === 1) return false;
  if (rm === 2) return neg;
  if (rm === 3) return !neg;
  return midpoint > 0 || (midpoint === 0 && (rm === 4 || (q & 1n) !== 0n));
}

function pack(q: bigint, quantum: number, neg: boolean, double: boolean, rm: number) {
  const value = Number(q) * 2 ** quantum;
  const max = double ? Number.MAX_VALUE : (2 - 2 ** -23) * 2 ** 127;
  if (value > max) return overflow(neg, double, rm);
  return neg ? -value : value;
}

// Round n/d * 2^e, where d is positive. The subnormal quantum is fixed;
// normal values retain 24 or 53 significant bits, including the hidden bit.
function round(n: bigint, d: bigint, e: number, double: boolean, rm: number, zero: number) {
  if (n === 0n) return zero;
  const neg = n < 0n;
  if (neg) n = -n;
  let log = bitLength(n) - bitLength(d);
  if (log >= 0 ? n < (d << BigInt(log)) : (n << BigInt(-log)) < d) log--;
  const exponent = log + e;
  const precision = double ? 53 : 24;
  if (exponent > (double ? 1023 : 127)) return overflow(neg, double, rm);
  const quantum = Math.max(exponent, double ? -1022 : -126) - precision + 1;
  const shift = e - quantum;
  if (shift >= 0) n <<= BigInt(shift);
  else d <<= BigInt(-shift);
  let q = n / d;
  const r = n % d;
  const twice = r * 2n;
  if (increment(q, r === 0n, twice < d ? -1 : twice > d ? 1 : 0, neg, rm)) q++;
  return pack(q, quantum, neg, double, rm);
}

export function fpConvert(value: number, double: boolean, rounding: number) {
  const rm = fpRoundingMode(rounding);
  if (!Number.isFinite(value) || value === 0) return value;
  const a = unpack(value);
  return round(a.n, 1n, a.e, double, rm, value);
}

export function fpBinary(op: 'add' | 'sub' | 'mul' | 'div', a: number, b: number, double: boolean, rounding: number) {
  const rm = fpRoundingMode(rounding);
  if (op === 'sub') { b = -b; op = 'add'; }
  const native = op === 'add' ? a + b : op === 'mul' ? a * b : a / b;
  if (!Number.isFinite(a) || !Number.isFinite(b) || (op === 'div' && b === 0))
    return double ? native : Math.fround(native);
  // Binary64 native arithmetic already performs one correctly rounded RNE.
  if (double && rm === 0) return native;
  const x = unpack(a), y = unpack(b);
  if (op === 'add') {
    const v = sum(x, y);
    return round(v.n, 1n, v.e, double, rm, zeroSum(a, b, rm));
  }
  if (op === 'mul') return round(x.n * y.n, 1n, x.e + y.e, double, rm, native);
  const negDivisor = y.n < 0n;
  return round(negDivisor ? -x.n : x.n, negDivisor ? -y.n : y.n, x.e - y.e, double, rm, native);
}

function integerSqrt(n: bigint) {
  if (n < 2n) return n;
  let q = 1n << BigInt(Math.ceil(bitLength(n) / 2));
  for (;;) {
    const next = (q + n / q) >> 1n;
    if (next >= q) return q;
    q = next;
  }
}

export function fpSqrt(a: number, double: boolean, rounding: number) {
  const rm = fpRoundingMode(rounding);
  if (!Number.isFinite(a) || a <= 0) return Math.sqrt(a);
  const x = unpack(a);
  const exponent = Math.floor((bitLength(x.n) - 1 + x.e) / 2);
  const quantum = Math.max(exponent, double ? -1022 : -126) - (double ? 52 : 23);
  let n = x.n, d = 1n;
  const shift = x.e - 2 * quantum;
  if (shift >= 0) n <<= BigInt(shift);
  else d <<= BigInt(-shift);
  let q = integerSqrt(n / d);
  // Compare the exact root to q+1/2 without approximating the root.
  const midpoint = 4n * n - d * (2n * q + 1n) ** 2n;
  if (increment(q, n === d * q * q, midpoint < 0n ? -1 : midpoint > 0n ? 1 : 0, false, rm)) q++;
  return pack(q, quantum, false, double, rm);
}

export function fpFma(a: number, b: number, c: number, double: boolean, rounding: number) {
  const rm = fpRoundingMode(rounding);
  if (![a, b, c].every(Number.isFinite)) {
    // A finite product is exact before the addition, even if the host's
    // intermediate multiplication would overflow to the opposite infinity.
    if (Number.isFinite(a) && Number.isFinite(b)) return c;
    const value = a * b + c;
    return double ? value : Math.fround(value);
  }
  const x = unpack(a), y = unpack(b), z = unpack(c);
  const v = sum({ n: x.n * y.n, e: x.e + y.e }, z);
  return round(v.n, 1n, v.e, double, rm, zeroSum(a * b, c, rm));
}
