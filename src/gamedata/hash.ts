const C1 = 0xcc9e2d51, C2 = 0x1b873593, ROUND = 0xe6546b64, FINAL1 = 0x85ebca6b, FINAL2 = 0xc2b2ae35;
const WORD = 4, HEX_DIGITS = 8, FNV_PRIME = 0x01000193, FOLD = 15;
const ONE_BYTE = 0x80, TWO_BYTES = 0x800, THREE_BYTES = 0x10000, SIX_BITS = 0x3f, CONTINUATION = 0x80;

const rotated = (x: number, r: number) => (x << r) | (x >>> (32 - r));
const scrambled = (k: number) => Math.imul(rotated(Math.imul(k, C1), 15), C2);
const mixed = (h: number, k: number) => (Math.imul(rotated(h ^ scrambled(k), 13), 5) + ROUND) | 0;

function finished(h: number, length: number): number {
  h ^= length;
  h = Math.imul(h ^ (h >>> 16), FINAL1);
  h = Math.imul(h ^ (h >>> 13), FINAL2);
  return (h ^ (h >>> 16)) >>> 0;
}

export function utf8Bytes(text: string): Uint8Array {
  const out: number[] = [];
  for (const c of text) {
    const p = c.codePointAt(0) ?? 0;
    if (p < ONE_BYTE)
      out.push(p);
    else if (p < TWO_BYTES)
      out.push(0xc0 | (p >> 6), CONTINUATION | (p & SIX_BITS));
    else if (p < THREE_BYTES)
      out.push(0xe0 | (p >> 12), CONTINUATION | ((p >> 6) & SIX_BITS), CONTINUATION | (p & SIX_BITS));
    else
      out.push(0xf0 | (p >> 18), CONTINUATION | ((p >> 12) & SIX_BITS), CONTINUATION | ((p >> 6) & SIX_BITS),
        CONTINUATION | (p & SIX_BITS));
  }
  return new Uint8Array(out);
}

function murmur3(bytes: Uint8Array): number {
  const whole = bytes.length - (bytes.length % WORD);
  let h = 0, tail = 0;
  for (let i = 0; i < whole; i += WORD)
    h = mixed(h, bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24));
  for (let i = bytes.length - 1; i >= whole; i--)
    tail = (tail << 8) | bytes[i];
  return finished(whole < bytes.length ? h ^ scrambled(tail) : h, bytes.length);
}

export const hashOf = (text: string) => murmur3(utf8Bytes(text));

export class ChangeHash {
  #h = 0;
  #length = 0;

  text(text: string) {
    for (let i = 0; i < text.length; i++)
      this.#h = mixed(this.#h, text.charCodeAt(i));
    this.#length += text.length;
  }

  bytes(bytes: Uint8Array) {
    const whole = bytes.length - (bytes.length % WORD), n = whole / WORD, imul = Math.imul;
    const words = new Uint32Array(bytes.buffer, bytes.byteOffset, n);
    let h = this.#h;
    for (let i = 0; i < n; i++) {
      h = imul(h ^ words[i], FNV_PRIME);
      h ^= h >>> FOLD;
    }
    for (let i = whole; i < bytes.length; i++)
      h = imul(h ^ bytes[i], FNV_PRIME);
    this.#h = h;
    this.#length += bytes.length;
  }

  get value(): string {
    return finished(this.#h, this.#length).toString(16).padStart(HEX_DIGITS, "0");
  }
}
