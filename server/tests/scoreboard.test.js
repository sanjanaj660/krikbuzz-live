const test = require('node:test');
const assert = require('node:assert');
const { computeScoreboard } = require('../services/scoreboard');

const ball = (o) => ({ innings: 1, runs: 0, wicket: false, isLegal: true, ...o });

test('empty innings gives zeros', () => {
  const sb = computeScoreboard([], 1);
  assert.deepStrictEqual([sb.runs, sb.wickets, sb.overs, sb.runRate], [0, 0, '0.0', 0]);
});

test('six legal balls make one over', () => {
  const balls = Array.from({ length: 6 }, () => ball({ runs: 1 }));
  const sb = computeScoreboard(balls, 1);
  assert.strictEqual(sb.overs, '1.0');
  assert.strictEqual(sb.runs, 6);
});

test('a wide adds runs but not a legal ball', () => {
  const sb = computeScoreboard([ball({ runs: 1, isLegal: false }), ball({ runs: 4 })], 1);
  assert.strictEqual(sb.runs, 5);
  assert.strictEqual(sb.overs, '0.1');
});

test('wickets are counted', () => {
  const sb = computeScoreboard([ball({ wicket: true }), ball({ wicket: true }), ball()], 1);
  assert.strictEqual(sb.wickets, 2);
});

test('run rate is runs per over, and innings are separate', () => {
  const balls = [...Array.from({ length: 12 }, () => ball({ runs: 1 })), ball({ innings: 2, runs: 6 })];
  const sb = computeScoreboard(balls, 1);
  assert.strictEqual(sb.runs, 12);
  assert.strictEqual(sb.runRate, 6);
});