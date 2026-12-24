import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeAudioPack } from './audioPack';
import { resolvePackedImageUrl, unpackImagePackBytes } from './imagePack';

function toArrayBuffer(view: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  return copy.buffer;
}

test('unpackImagePackBytes decodes valid KHAP image pack entries', () => {
  const imgA = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02]);
  const imgB = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x0a, 0x0b, 0x0c]);
  const packed = encodeAudioPack([
    { url: '/src/assets/images/consonants/05.jpg', data: imgA },
    { url: '/src/assets/images/consonants/08.jpg', data: imgB },
  ]);

  const map = unpackImagePackBytes(toArrayBuffer(packed));
  assert.ok(map);
  assert.equal(map.size, 2);
  assert.deepEqual(new Uint8Array(map.get('/src/assets/images/consonants/05.jpg')!), imgA);
  assert.deepEqual(new Uint8Array(map.get('/src/assets/images/consonants/08.jpg')!), imgB);
});

test('unpackImagePackBytes returns null for invalid data', () => {
  const bad = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(unpackImagePackBytes(toArrayBuffer(bad)), null);
});

test('resolvePackedImageUrl prefers blob URL and falls back to original path', () => {
  const blobMap = new Map<string, string>([
    ['/src/assets/images/khmer_01_stork_1797969026897.jpg', 'blob:http://localhost/stork'],
  ]);

  assert.equal(
    resolvePackedImageUrl('/src/assets/images/khmer_01_stork_1797969026897.jpg', blobMap),
    'blob:http://localhost/stork',
  );
  assert.equal(
    resolvePackedImageUrl('/src/assets/images/consonants/33.jpg', blobMap),
    '/src/assets/images/consonants/33.jpg',
  );
});
