export interface AudioPackEntry {
  url: string;
  offset: number;
  length: number;
}

export interface ParsedAudioPack {
  version: number;
  entries: AudioPackEntry[];
  payloadOffset: number;
  buffer: ArrayBuffer;
}

const PACK_MAGIC = new Uint8Array([0x4b, 0x48, 0x41, 0x50]); // "KHAP"
const PACK_VERSION = 1;
const HEADER_PREFIX_BYTES = 12; // 4 magic + 4 version + 4 headerLength

/**
 * Encodes a list of named binary clips into a single compact binary pack:
 * [4B magic "KHAP"][4B uint32 LE version][4B uint32 LE headerJsonLen][header JSON][raw payload]
 */
export function encodeAudioPack(clips: Array<{ url: string; data: Uint8Array }>): Uint8Array {
  const entries: AudioPackEntry[] = [];
  let payloadSize = 0;

  for (const clip of clips) {
    entries.push({
      url: clip.url,
      offset: payloadSize,
      length: clip.data.byteLength,
    });
    payloadSize += clip.data.byteLength;
  }

  const encoder = new TextEncoder();
  const headerBytes = encoder.encode(JSON.stringify(entries));
  const totalSize = HEADER_PREFIX_BYTES + headerBytes.byteLength + payloadSize;
  const output = new Uint8Array(totalSize);
  const view = new DataView(output.buffer, output.byteOffset, output.byteLength);

  output.set(PACK_MAGIC, 0);
  view.setUint32(4, PACK_VERSION, true);
  view.setUint32(8, headerBytes.byteLength, true);
  output.set(headerBytes, HEADER_PREFIX_BYTES);

  let writeOffset = HEADER_PREFIX_BYTES + headerBytes.byteLength;
  for (const clip of clips) {
    output.set(clip.data, writeOffset);
    writeOffset += clip.data.byteLength;
  }

  return output;
}

/**
 * Validates and parses a binary audio pack ArrayBuffer.
 * Returns null if magic, version, JSON header, or bounds are invalid.
 */
export function parseAudioPack(buffer: ArrayBuffer): ParsedAudioPack | null {
  if (!buffer || buffer.byteLength < HEADER_PREFIX_BYTES) return null;

  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < PACK_MAGIC.length; i++) {
    if (bytes[i] !== PACK_MAGIC[i]) return null;
  }

  const view = new DataView(buffer);
  const version = view.getUint32(4, true);
  if (version !== PACK_VERSION) return null;

  const headerLength = view.getUint32(8, true);
  const payloadOffset = HEADER_PREFIX_BYTES + headerLength;
  if (headerLength === 0 || payloadOffset > buffer.byteLength) return null;

  let parsed: unknown;
  try {
    const decoder = new TextDecoder();
    const headerText = decoder.decode(bytes.subarray(HEADER_PREFIX_BYTES, payloadOffset));
    parsed = JSON.parse(headerText);
  } catch {
    return null;
  }

  if (!Array.isArray(parsed)) return null;

  const entries: AudioPackEntry[] = [];
  const payloadLength = buffer.byteLength - payloadOffset;
  for (const item of parsed) {
    if (
      !item ||
      typeof item !== 'object' ||
      typeof (item as AudioPackEntry).url !== 'string' ||
      typeof (item as AudioPackEntry).offset !== 'number' ||
      typeof (item as AudioPackEntry).length !== 'number'
    ) {
      return null;
    }
    const { url, offset, length } = item as AudioPackEntry;
    if (offset < 0 || length < 0 || !Number.isInteger(offset) || !Number.isInteger(length)) {
      return null;
    }
    if (offset + length > payloadLength) return null;
    entries.push({ url, offset, length });
  }

  return {
    version,
    entries,
    payloadOffset,
    buffer,
  };
}

/**
 * Unpacks all entries into independent ArrayBuffer copies so Web Audio decodeAudioData
 * detaching a buffer can never affect the shared pack or other clips.
 */
export function unpackAudioPackToMap(pack: ParsedAudioPack): Map<string, ArrayBuffer> {
  const map = new Map<string, ArrayBuffer>();
  for (const entry of pack.entries) {
    const start = pack.payloadOffset + entry.offset;
    const end = start + entry.length;
    map.set(entry.url, pack.buffer.slice(start, end));
  }
  return map;
}
