const MANTISSA_BITS = 52n, EXPONENT_BIAS = 1075n, EXPONENT_MASK = 0x7ffn;
const NEAR_TIE = 2 ** -50, HALF = 0.5;
const FILE_DIGITS = 6;
const bits = new DataView(new ArrayBuffer(8));

function exactRounded(a: number, digits: number): number {
  bits.setFloat64(0, a);
  const word = bits.getBigUint64(0), exponent = (word >> MANTISSA_BITS) & EXPONENT_MASK;
  const fraction = word & ((1n << MANTISSA_BITS) - 1n);
  const mantissa = exponent ? fraction | (1n << MANTISSA_BITS) : fraction;
  const shift = (exponent ? exponent : 1n) - EXPONENT_BIAS, scaled = mantissa * 10n ** BigInt(digits);
  if (shift >= 0n)
    return Number(scaled << shift);
  const whole = scaled >> -shift, rest = scaled - (whole << -shift), half = 1n << (-shift - 1n);
  return Number(rest > half || (rest === half && whole % 2n === 1n) ? whole + 1n : whole);
}

export function pyRound(x: number, digits: number): number {
  const scale = 10 ** digits, a = Math.abs(x), y = a * scale, whole = Math.floor(y), part = y - whole;
  const n = Math.abs(part - HALF) <= y * NEAR_TIE ? exactRounded(a, digits) : part < HALF ? whole : whole + 1;
  const r = n / scale;
  return x < 0 || Object.is(x, -0) ? -r : r;
}

export const fileFloat = (x: number) => pyRound(Math.fround(x), FILE_DIGITS);
