import assert from 'node:assert/strict';
import test from 'node:test';
import { computeStrokeOrder } from './autoDraw';

test('computeStrokeOrder returns empty result for blank mask', () => {
  const mask = new Uint8Array(100);
  const res = computeStrokeOrder(mask, 10, 10);
  assert.equal(res.totalInk, 0);
  assert.equal(res.componentCount, 0);
  assert.equal(res.headPoints.length, 0);
  assert.ok(res.order.every((v) => v === -1));
});

test('computeStrokeOrder assigns normalized [0, 1] order to connected stroke', () => {
  const w = 16;
  const h = 16;
  const mask = new Uint8Array(w * h);
  for (let x = 2; x <= 13; x++) {
    mask[8 * w + x] = 1;
    mask[9 * w + x] = 1;
  }

  const res = computeStrokeOrder(mask, w, h);
  assert.equal(res.componentCount, 1);
  assert.equal(res.totalInk, 24);
  assert.ok(res.headPoints.length > 0);

  let minOrder = Infinity;
  let maxOrder = -Infinity;
  for (let i = 0; i < w * h; i++) {
    if (mask[i] === 1) {
      assert.ok(res.order[i] >= 0 && res.order[i] <= 1);
      minOrder = Math.min(minOrder, res.order[i]);
      maxOrder = Math.max(maxOrder, res.order[i]);
    } else {
      assert.equal(res.order[i], -1);
    }
  }
  assert.equal(minOrder, 0);
  assert.equal(maxOrder, 1);
});

test('computeStrokeOrder traverses multiple disconnected components left-to-right', () => {
  const w = 24;
  const h = 12;
  const mask = new Uint8Array(w * h);
  // Left component (3x3 block)
  for (let y = 3; y <= 5; y++) {
    for (let x = 2; x <= 4; x++) {
      mask[y * w + x] = 1;
    }
  }
  // Right component (3x3 block)
  for (let y = 3; y <= 5; y++) {
    for (let x = 16; x <= 18; x++) {
      mask[y * w + x] = 1;
    }
  }

  const res = computeStrokeOrder(mask, w, h);
  assert.equal(res.componentCount, 2);
  assert.equal(res.totalInk, 18);

  // Left component must finish before right component starts
  const leftMax = Math.max(
    res.order[3 * w + 2],
    res.order[4 * w + 3],
    res.order[5 * w + 4],
  );
  const rightMin = Math.min(
    res.order[3 * w + 16],
    res.order[4 * w + 17],
    res.order[5 * w + 18],
  );
  assert.ok(leftMax < rightMin, `Expected left component (${leftMax}) to draw before right (${rightMin})`);
});
