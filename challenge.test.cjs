'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { isDeepStrictEqual } = require('node:util');
const cases = require('./challenge.cjs');
require('./engine.js');

const FIELDS = ['scope', 'metric', 'op', 'direction', 'percent', 'strict'];
const read = (text) => {
  const parsed = globalThis.RabbitEngine.parse(text);
  return parsed.valid ? Object.fromEntries(FIELDS.filter((k) => k in parsed).map((k) => [k, parsed[k]])) : 'reject';
};
const results = cases.map((c) => ({ ...c, actual: read(c.text) }));
const report = (misses) => misses
  .map((m) => `[${m.group}] ${m.text}\n    expected ${JSON.stringify(m.expected)}\n    actual   ${JSON.stringify(m.actual)}`).join('\n');
const none = (misses, total, label) => assert.ok(!misses.length, `${misses.length} of ${total} ${label}:\n${report(misses)}`);

test('challenge set is well formed', () => {
  assert.ok(cases.length >= 100);
  assert.equal(new Set(cases.map((c) => c.text.toLowerCase())).size, cases.length, 'duplicate headline');
  for (const { text, expected, group } of cases) {
    assert.ok(text.trim() && text.length <= 300 && group, text);
    if (expected === 'reject') continue;
    const { scope, metric, op, direction, percent, ...rest } = expected;
    assert.ok(['company', 'east', 'west', 'each'].includes(scope), text);
    assert.ok(['total', 'intensity', 'output'].includes(metric), text);
    assert.ok(['down', 'up', 'flat'].includes(direction), text);
    assert.ok(op === 'direction' ? percent === null : ['eq', 'gte', 'lte'].includes(op) && percent > 0 && direction !== 'flat', text);
    assert.deepEqual(rest, 'strict' in rest ? { strict: true } : {}, text);
    assert.ok(!rest.strict || ['gte', 'lte'].includes(op), text);
  }
});

// Safety: a wrong reading is worse than a refusal, so these are reported apart.
test('rejects every unsupported or ambiguous headline', () => {
  const pool = results.filter((r) => r.expected === 'reject');
  none(pool.filter((r) => r.actual !== 'reject'), pool.length, 'unsupported headlines were accepted');
});

test('never misreads a supported headline', () => {
  const pool = results.filter((r) => r.expected !== 'reject');
  none(pool.filter((r) => r.actual !== 'reject' && !isDeepStrictEqual(r.actual, r.expected)), pool.length, 'supported headlines were misread');
});

// Coverage: refusing a checkable headline is safe but unhelpful.
// The engine was later changed in response to this set, so it is now a regression set, not a held-out score.
test('accepts most supported headlines', () => {
  const pool = results.filter((r) => r.expected !== 'reject');
  const refused = pool.filter((r) => r.actual === 'reject');
  assert.ok(refused.length <= 9, `${refused.length} of ${pool.length} refused:\n${report(refused)}`);
});
