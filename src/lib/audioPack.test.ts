import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeAudioPack, parseAudioPack, unpackAudioPackToMap } from './audioPack';

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

test('round-trips multiple audio clips with exact bytes', () => {
  const clipA = new Uint8Array([0xff, 0xfb, 0x90, 0x00, 0x01, 0x02]);
  const clipB = new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x09, 0x0a]);
  const packed = encodeAudioPack([
    { url: '/src/assets/audio/01_char.mp3', data: clipA },
    { url: '/src/assets/audio/01_word.mp3', data: clipB },
  ]);

  const parsed = parseAudioPack(toArrayBuffer(packed));
  assert.ok(parsed, 'pack should parse cleanly');
  assert.equal(parsed.version, 1);
  assert.equal(parsed.entries.length, 2);

  const map = unpackAudioPackToMap(parsed);
  assert.deepEqual(new Uint8Array(map.get('/src/assets/audio/01_char.mp3')!), clipA);
  assert.deepEqual(new Uint8Array(map.get('/src/assets/audio/01_word.mp3')!), clipB);
});

test('unpacked clip ArrayBuffers are isolated copies', () => {
  const clipA = new Uint8Array([1, 2, 3, 4]);
  const packed = encodeAudioPack([{ url: '/a.mp3', data: clipA }]);
  const parsed = parseAudioPack(toArrayBuffer(packed));
  assert.ok(parsed);
  const map = unpackAudioPackToMap(parsed);
  const extracted = new Uint8Array(map.get('/a.mp3')!);
  extracted[0] = 99;
  assert.equal(new Uint8Array(parsed.buffer)[parsed.payloadOffset], 1);
});

test('rejects invalid magic header and truncated payloads', () => {
  const badMagic = new Uint8Array([0x00, 0x01, 0x02, 0x03, 1, 0, 0, 0, 2, 0, 0, 0, 91, 93]);
  assert.equal(parseAudioPack(badMagic.buffer), null);

  const packed = encodeAudioPack([{ url: '/a.mp3', data: new Uint8Array([1, 2, 3, 4]) }]);
  const truncated = packed.slice(0, packed.byteLength - 2);
  assert.equal(parseAudioPack(truncated.buffer), null);
});

test('rejects empty or undersized buffers', () => {
  assert.equal(parseAudioPack(new ArrayBuffer(0)), null);
  assert.equal(parseAudioPack(new ArrayBuffer(8)), null);
});
