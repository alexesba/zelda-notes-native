import { utf8 } from "./byml.ts";

const MAGIC = "SARC", LITTLE_ENDIAN = 0xfeff;
const HEADER_SIZE_AT = 4, ORDER_AT = 6, DATA_AT = 0x0c, NODES_HEAD_SIZE_AT = 4, NODE_COUNT_AT = 6;
const NODE_BYTES = 16, NAMES_HEAD_BYTES = 8, NAME_ALIGN = 4, NAME_SHIFT = 24, NAME_OFFSET = 0xffffff;
const ATTRIBUTES_AT = 4, START_AT = 8, END_AT = 12;

export function sarcFiles(data: ArrayBuffer): Map<string, () => ArrayBuffer> {
  const bytes = new Uint8Array(data), view = new DataView(data);
  if (data.byteLength < DATA_AT + 4 || String.fromCharCode(...bytes.subarray(0, MAGIC.length)) !== MAGIC ||
    view.getUint16(ORDER_AT, true) !== LITTLE_ENDIAN)
    throw new Error("not a little-endian SARC archive");
  const nodesAt = view.getUint16(HEADER_SIZE_AT, true), dataAt = view.getUint32(DATA_AT, true);
  const count = view.getUint16(nodesAt + NODE_COUNT_AT, true);
  const nodes = nodesAt + view.getUint16(nodesAt + NODES_HEAD_SIZE_AT, true);
  const namesAt = nodes + NODE_BYTES * count + NAMES_HEAD_BYTES;
  const out = new Map<string, () => ArrayBuffer>();
  for (let i = 0; i < count; i++) {
    const node = nodes + NODE_BYTES * i, attributes = view.getUint32(node + ATTRIBUTES_AT, true);
    const start = dataAt + view.getUint32(node + START_AT, true), end = dataAt + view.getUint32(node + END_AT, true);
    if (end < start || end > data.byteLength)
      throw new Error(`the SARC file ${i} runs past the archive's end`);
    const nameAt = namesAt + (attributes & NAME_OFFSET) * NAME_ALIGN, nameEnd = bytes.indexOf(0, nameAt);
    if (attributes >>> NAME_SHIFT && nameEnd < 0)
      throw new Error(`the SARC file ${i}'s name has no end`);
    const name = attributes >>> NAME_SHIFT ? utf8(bytes, nameAt, nameEnd)
      : `#${view.getUint32(node, true).toString(16).padStart(8, "0")}`;
    out.set(name, () => data.slice(start, end));
  }
  return out;
}
