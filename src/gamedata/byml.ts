import { cached } from "../cached.ts";
import { charText } from "./base64.ts";

export type BymlValue = null | boolean | number | bigint | string | BymlValue[] | { [key: string]: BymlValue };
type Column = { length: number; uint(i: number): number | undefined };

const LITTLE_ENDIAN: Readonly<Record<string, boolean>> = { YB: true, BY: false };
const KEYS_AT = 4, STRINGS_AT = 8, ROOT_AT = 12;
const HEAD = 4, SLOT = 4, WIDE = 8, DICT_ENTRY = 8, COUNT_AT = 1, TYPE_AT = 3, TYPE_BYTES = 1;
const STRING = 0xa0, ARRAY = 0xc0, DICT = 0xc1, BOOL = 0xd0, INT = 0xd1, FLOAT = 0xd2, UINT = 0xd3, INT64 = 0xd4,
  UINT64 = 0xd5, DOUBLE = 0xd6, NULL = 0xff;
const CONTAINERS = [ARRAY, DICT], WHOLE = [INT, UINT];
const PROTOTYPE_KEY = "__proto__";
const ASCII_END = 0x80, REPLACEMENT = 0xfffd, CONTINUATION_LOW = 0x80, CONTINUATION_HIGH = 0xbf;
const hex = (n: number) => `0x${n.toString(16)}`;

export class BymlError extends Error {
  override name = "BymlError";
}

function continuations(lead: number): number {
  return lead >= 0xf0 && lead <= 0xf4 ? 3 : lead >= 0xe0 && lead <= 0xef ? 2 : lead >= 0xc2 && lead <= 0xdf ? 1 : 0;
}

function ascii(bytes: Uint8Array, start: number, end: number): string | null {
  for (let i = start; i < end; i++)
    if (bytes[i] >= ASCII_END)
      return null;
  return charText(bytes.subarray(start, end));
}

export function utf8(bytes: Uint8Array, start: number, end: number): string {
  const plain = ascii(bytes, start, end);
  if (plain !== null)
    return plain;
  const points: number[] = [];
  for (let i = start; i < end;) {
    const lead = bytes[i++];
    let left = continuations(lead);
    if (lead < ASCII_END || !left) {
      points.push(lead < ASCII_END ? lead : REPLACEMENT);
      continue;
    }
    let point = lead & (0x7f >> (left + 1));
    let low = lead === 0xe0 ? 0xa0 : lead === 0xf0 ? 0x90 : CONTINUATION_LOW;
    let high = lead === 0xed ? 0x9f : lead === 0xf4 ? 0x8f : CONTINUATION_HIGH;
    for (; left > 0 && i < end && bytes[i] >= low && bytes[i] <= high; left--, i++) {
      point = (point << 6) | (bytes[i] & 0x3f);
      low = CONTINUATION_LOW;
      high = CONTINUATION_HIGH;
    }
    points.push(left ? REPLACEMENT : point);
  }
  return String.fromCodePoint(...points);
}

export class Byml {
  readonly #bytes: Uint8Array;
  readonly #view: DataView;
  readonly #little: boolean;
  readonly #keysAt: number;
  readonly #keyCount: number;
  readonly #keys = new Map<number, string>();
  readonly #keyAt = (i: number) => this.#tableString(this.#keysAt, i);
  readonly #stringsAt: number;
  readonly #stringCount: number;
  readonly #strings = new Map<number, string>();
  readonly #string = (i: number) => {
    if (i >= this.#stringCount)
      throw new BymlError(`BYML string ${i} is not in the file's string table`);
    return this.#tableString(this.#stringsAt, i);
  };
  readonly #rootAt: number;
  readonly #float: (x: number) => number;

  constructor(data: ArrayBuffer, float: (x: number) => number = (x) => x) {
    this.#bytes = new Uint8Array(data);
    this.#view = new DataView(data);
    const little = LITTLE_ENDIAN[String.fromCharCode(this.#bytes[0], this.#bytes[1])];
    if (data.byteLength < ROOT_AT + SLOT || little === undefined)
      throw new BymlError("not a BYML file");
    this.#little = little;
    this.#keysAt = this.#u32(KEYS_AT);
    this.#keyCount = this.#keysAt ? this.#count(this.#keysAt) : 0;
    this.#refuseUnendedKeys();
    this.#stringsAt = this.#u32(STRINGS_AT);
    this.#stringCount = this.#stringsAt ? this.#count(this.#stringsAt) : 0;
    this.#rootAt = this.#u32(ROOT_AT);
    this.#float = float;
  }

  value(): BymlValue {
    return this.#rootAt ? this.#node(this.#rootAt) : null;
  }

  get(key: string): BymlValue | undefined {
    const root = this.#rootDict(), entry = root === null ? null : this.#entry(root, key);
    return entry === null ? undefined : this.#slot(this.#bytes[entry + TYPE_AT], entry + SLOT);
  }

  column(path: readonly string[], key: string): Column | null {
    let node = this.#rootDict();
    for (const step of path) {
      const entry = node !== null && this.#type(node) === DICT ? this.#entry(node, step) : null;
      node = entry !== null && CONTAINERS.includes(this.#bytes[entry + TYPE_AT]) ? this.#u32(entry + SLOT) : null;
    }
    if (node === null || this.#type(node) !== ARRAY)
      return null;
    const list = node, length = this.#items(list), slots = this.#slotsOf(list, length);
    return { length, uint: (i) => {
      const entry = this.#bytes[list + HEAD + i] === DICT ? this.#entry(this.#word(slots + SLOT * i), key) : null;
      return entry !== null && WHOLE.includes(this.#bytes[entry + TYPE_AT]) ? this.#word(entry + SLOT) : undefined;
    } };
  }

  #rootDict(): number | null {
    return this.#rootAt && this.#type(this.#rootAt) === DICT ? this.#rootAt : null;
  }

  #entry(dict: number, key: string): number | null {
    for (let i = 0, n = this.#entries(dict); i < n; i++) {
      const entry = dict + HEAD + DICT_ENTRY * i;
      if (this.#key(this.#u24(entry)) === key)
        return entry;
    }
    return null;
  }

  #inFile(at: number, size: number): number {
    if (at + size > this.#bytes.length)
      throw new BymlError(`the BYML data at ${hex(at)} runs past the file's end`);
    return at;
  }

  #u32(at: number): number {
    return this.#word(this.#inFile(at, SLOT));
  }

  #word(at: number): number {
    return this.#view.getUint32(at, this.#little);
  }

  #u24(at: number): number {
    const b = this.#bytes;
    return this.#little ? b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) : (b[at] << 16) | (b[at + 1] << 8) | b[at + 2];
  }

  #type(at: number): number {
    return this.#bytes[this.#inFile(at, TYPE_BYTES)];
  }

  #slotsOf(array: number, n: number): number {
    return array + HEAD + ((n + SLOT - 1) & ~(SLOT - 1));
  }

  #count(at: number): number {
    return this.#u24(this.#inFile(at, HEAD) + COUNT_AT);
  }

  #entries(dict: number): number {
    const n = this.#u24(dict + COUNT_AT);
    this.#inFile(dict + HEAD, DICT_ENTRY * n);
    return n;
  }

  #items(array: number): number {
    const n = this.#u24(array + COUNT_AT);
    this.#inFile(this.#slotsOf(array, n), SLOT * n);
    return n;
  }

  #refuseUnendedKeys() {
    if (this.#keyCount)
      this.#key(this.#keyCount - 1);
  }

  #key(index: number): string {
    if (index >= this.#keyCount)
      throw new BymlError(`BYML key ${index} is not in the file's key table`);
    return cached(this.#keys, index, this.#keyAt);
  }

  #tableString(tableAt: number, i: number): string {
    const start = tableAt + this.#u32(tableAt + HEAD + SLOT * i), end = this.#bytes.indexOf(0, start);
    if (end < 0)
      throw new BymlError(`the BYML string at ${hex(start)} has no end`);
    return utf8(this.#bytes, start, end);
  }

  #node(at: number): BymlValue {
    const type = this.#type(at);
    if (type === DICT) {
      const dict: { [key: string]: BymlValue } = {};
      for (let i = 0, n = this.#entries(at); i < n; i++) {
        const entry = at + HEAD + DICT_ENTRY * i;
        const key = this.#key(this.#u24(entry)), value = this.#slot(this.#bytes[entry + TYPE_AT], entry + SLOT);
        if (key === PROTOTYPE_KEY)
          Object.defineProperty(dict, key, { value, enumerable: true, writable: true, configurable: true });
        else
          dict[key] = value;
      }
      return dict;
    }
    if (type !== ARRAY)
      throw new BymlError(`BYML node type ${hex(type)} at ${hex(at)} is not read`);
    const n = this.#items(at), slots = this.#slotsOf(at, n), list = new Array<BymlValue>(n);
    for (let i = 0; i < n; i++)
      list[i] = this.#slot(this.#bytes[at + HEAD + i], slots + SLOT * i);
    return list;
  }

  #slot(type: number, at: number): BymlValue {
    const view = this.#view;
    switch (type) {
      case STRING:
        return cached(this.#strings, this.#u32(at), this.#string);
      case ARRAY:
      case DICT:
        return this.#node(this.#u32(at));
      case BOOL:
        return this.#u32(at) !== 0;
      case INT:
        return view.getInt32(this.#inFile(at, SLOT), this.#little);
      case FLOAT:
        return this.#float(view.getFloat32(this.#inFile(at, SLOT), this.#little));
      case UINT:
        return this.#u32(at);
      case INT64:
        return view.getBigInt64(this.#inFile(this.#u32(at), WIDE), this.#little);
      case UINT64:
        return view.getBigUint64(this.#inFile(this.#u32(at), WIDE), this.#little);
      case DOUBLE:
        return view.getFloat64(this.#inFile(this.#u32(at), WIDE), this.#little);
      case NULL:
        return null;
    }
    throw new BymlError(`BYML value type ${hex(type)} at ${hex(at)} is not read`);
  }
}
