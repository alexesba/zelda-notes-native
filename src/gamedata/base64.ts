const code = (c: string) => c.charCodeAt(0);
const span = (first: string, last: string) =>
  Array.from({ length: code(last) - code(first) + 1 }, (_, i) => code(first) + i);
const CODES = Uint8Array.from([...span("A", "Z"), ...span("a", "z"), ...span("0", "9"), code("+"), code("/")]);
const PAD = "=";
const VALUES = new Uint8Array(CODES.reduce((most, c) => Math.max(most, c + 1), 0));
CODES.forEach((c, i) => {
  VALUES[c] = i;
});
const GROUP_BYTES = 3, GROUP_LETTERS = 4, SIX = 6, LOW_SIX = 0x3f, BYTE = 8, LOW_BYTE = 0xff, LETTERS_A_CALL = 4096;
const LOW_TWELVE = 0xfff;
const PAIRS = Array.from({ length: LOW_TWELVE + 1 },
  (_, i) => String.fromCharCode(CODES[i >> SIX], CODES[i & LOW_SIX]));

const BASE64_PIECE = 3072;

export const piecesOf = (bytes: number) => Math.ceil(bytes / BASE64_PIECE);

export function* base64Pieces(bytes: Uint8Array): Generator<[at: number, text: string]> {
  for (let at = 0; at < bytes.length; at += BASE64_PIECE)
    yield [at, toBase64(bytes.subarray(at, at + BASE64_PIECE))];
}

export function charText(codes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < codes.length; i += LETTERS_A_CALL)
    text += String.fromCharCode(...codes.subarray(i, i + LETTERS_A_CALL));
  return text;
}

export function toBase64(bytes: Uint8Array): string {
  const whole = bytes.length - (bytes.length % GROUP_BYTES);
  let text = "";
  for (let i = 0; i < whole; i += GROUP_BYTES) {
    const n = (bytes[i] << (2 * BYTE)) | (bytes[i + 1] << BYTE) | bytes[i + 2];
    text += PAIRS[n >> (2 * SIX)] + PAIRS[n & LOW_TWELVE];
  }
  if (whole === bytes.length)
    return text;
  const two = bytes.length - whole > 1, n = (bytes[whole] << (2 * BYTE)) | ((two ? bytes[whole + 1] : 0) << BYTE);
  return text + PAIRS[n >> (2 * SIX)] + (two ? String.fromCharCode(CODES[(n >> SIX) & LOW_SIX]) : PAD) + PAD;
}

export const base64Length = (text: string) =>
  text.length / GROUP_LETTERS * GROUP_BYTES - (text.endsWith(PAD + PAD) ? 2 : text.endsWith(PAD) ? 1 : 0);

export function intoPiece(into: Uint8Array, size: number, at: number, text: string): Uint8Array {
  const all = into.length === size ? into : new Uint8Array(size);
  fromBase64(text, all, at);
  return all;
}

export function fromBase64(text: string, into: Uint8Array, at = 0) {
  const end = at + base64Length(text);
  for (let i = 0, o = at; o < end; i += GROUP_LETTERS) {
    const n = (VALUES[text.charCodeAt(i)] << (3 * SIX)) | (VALUES[text.charCodeAt(i + 1)] << (2 * SIX)) |
      (VALUES[text.charCodeAt(i + 2)] << SIX) | VALUES[text.charCodeAt(i + 3)];
    for (let shift = 2 * BYTE; shift >= 0 && o < end; shift -= BYTE)
      into[o++] = (n >> shift) & LOW_BYTE;
  }
}
