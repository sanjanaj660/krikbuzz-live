const test = require('node:test');
const assert = require('node:assert');
const { isBlockedByList } = require('../services/moderation');
const { allow, _reset } = require('../services/rateLimit');
const { numbersGrounded } = require('../services/ask');

test('blocklist catches abuse, including disguised spelling', () => {
  assert.strictEqual(isBlockedByList('you are an idiot'), true);
  assert.strictEqual(isBlockedByList('what an id1ot'), true);
  assert.strictEqual(isBlockedByList('what a shot by Kohli!'), false);
});

test('rate limit allows 5 per 10s, blocks the 6th, then recovers', () => {
  _reset();
  for (let i = 0; i < 5; i++) assert.strictEqual(allow('u1', 5, 10000, 1000 + i), true);
  assert.strictEqual(allow('u1', 5, 10000, 1100), false);
  assert.strictEqual(allow('u1', 5, 10000, 11100), true);
});

test('numbersGrounded rejects invented numbers', () => {
  const stats = { innings: [{ score: '142/3', overs: '16.4' }] };
  assert.strictEqual(numbersGrounded('India are 142/3 after 16.4 overs.', stats), true);
  assert.strictEqual(numbersGrounded('India are 150/3 after 16.4 overs.', stats), false);
});