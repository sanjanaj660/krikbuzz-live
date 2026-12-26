const test = require('node:test');
const assert = require('node:assert');
const { bucketFor, pointsFor } = require('../services/predictions');

test('bucketFor maps runs to buckets', () => {
  assert.deepStrictEqual([0, 5, 6, 10, 11, 30].map(bucketFor), ['0-5', '0-5', '6-10', '6-10', '11+', '11+']);
});

test('pointsFor gives 10 exact, 3 adjacent, 0 otherwise', () => {
  assert.strictEqual(pointsFor('6-10', '6-10'), 10);
  assert.strictEqual(pointsFor('0-5', '6-10'), 3);
  assert.strictEqual(pointsFor('11+', '6-10'), 3);
  assert.strictEqual(pointsFor('0-5', '11+'), 0);
});