'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
require('./engine.js');
const { parse, evaluate } = globalThis.RabbitEngine;

// Fictional Riverloom records at each edition.
const at0850 = { east1: 5000, east2: 6000, cloth1: 100, cloth2: 200, west1: null, west2: null };
const at0856 = { ...at0850, west1: 15000, west2: 10000 };
const at0859 = { ...at0850, west1: 15000, west2: 13000 };
const modified = { ...at0850, west1: 15000, west2: 14000 };
const check = (text, data) => evaluate(parse(text), data);
const status = (text, data) => check(text, data).status;
const claim = (scope, metric, op, direction, percent = null) => ({ scope, metric, op, direction, percent, valid: true });

test('loads as a plain browser script with one global', () => {
  const box = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, 'engine.js'), 'utf8'), box);
  assert.deepEqual(Object.keys(box), ['RabbitEngine']);
  assert.deepEqual(Object.keys(box.RabbitEngine).sort(), ['evaluate', 'parse']);
});

test('parse: supported wordings', () => {
  const cases = [
    ['Riverloom cut water use by 40% across its factories.', 'company', 'total', 'eq', 'down', 40],
    ['Riverloom overall cut water use per metre by 40%', 'company', 'intensity', 'eq', 'down', 40],
    ['East cut water use per metre by 40%', 'east', 'intensity', 'eq', 'down', 40],
    ['Riverloom’s East mill used 40 per cent less water per metre of cloth', 'east', 'intensity', 'eq', 'down', 40],
    ['For every metre of cloth, East used forty percent less water', 'east', 'intensity', 'eq', 'down', 40],
    ['Riverloom cut water use per metre by 40% at its East factory', 'east', 'intensity', 'eq', 'down', 40],
    ['Riverloom cut total water use by at least 5%', 'company', 'total', 'gte', 'down', 5],
    ['The company reduced water consumption by up to 20%', 'company', 'total', 'lte', 'down', 20],
    ['Riverloom cut water use by no more than 20%', 'company', 'total', 'lte', 'down', 20],
    ['Riverloom cut water use by no less than 12.5%', 'company', 'total', 'gte', 'down', 12.5],
    ["West's water use fell", 'west', 'total', 'direction', 'down', null],
    ["East's overall water use rose 20%", 'east', 'total', 'eq', 'up', 20],
    ['Riverloom water use was unchanged', 'company', 'total', 'direction', 'flat', null],
    ["Riverloom's water use did not change", 'company', 'total', 'direction', 'flat', null],
    ['Each factory cut water use by 5%', 'each', 'total', 'eq', 'down', 5],
    ['Both mills cut water use per metre', 'each', 'intensity', 'direction', 'down', null],
    ['Riverloom cut water use by 5% across both factories', 'company', 'total', 'eq', 'down', 5],
    ['East and West combined cut water use by 5%', 'company', 'total', 'eq', 'down', 5],
    ['East became 40% less water-intensive', 'east', 'intensity', 'eq', 'down', 40],
    ['East used 40% less water per metre than before', 'east', 'intensity', 'eq', 'down', 40],
    ['East doubled cloth output', 'east', 'output', 'eq', 'up', 100],
    ['East halved its water use', 'east', 'total', 'eq', 'down', 50],
    ['Riverloom cut water use by a quarter', 'company', 'total', 'eq', 'down', 25],
  ];
  for (const [text, scope, metric, op, direction, percent] of cases) {
    assert.deepEqual(parse(text), { scope, metric, op, direction, percent, valid: true }, text);
  }
});

test('parse: strict thresholds carry an extra strict flag', () => {
  assert.deepEqual(parse('East cut water use per metre by more than 40%'),
    { ...claim('east', 'intensity', 'gte', 'down', 40), strict: true });
  assert.deepEqual(parse('East cut water use per metre by less than 40%'),
    { ...claim('east', 'intensity', 'lte', 'down', 40), strict: true });
});

test('parse: fails closed on wording the records cannot settle', () => {
  const bad = [
    '', 'hello', null, 'x'.repeat(5000),
    'Water use fell 40%',                                   // no scope
    'Northloom cut water use by 40%',                       // other company
    'Riverloom cut emissions by 40%', 'Riverloom cut water costs by 40%',
    'Emissions per parcel fell 30%',
    'Riverloom cut water use per worker by 40%',            // other denominator
    'Riverloom cut water use by 40 percentage points',
    'Riverloom cut water use to 40%',                       // level, not change
    'Riverloom cut water use by about 40%', 'Riverloom cut water use by nearly 40%',
    'Riverloom cut water use by 30-40%', 'Riverloom cut water use by a third',
    'Riverloom cut water use from 20,000 to 16,000 litres',
    'Riverloom did not cut water use by 40%', 'Riverloom will cut water use by 40%',
    'Riverloom to cut water use by 40%', 'Riverloom cut water use by 40% last year',
    'One Riverloom factory cut water use by 40%', 'Riverloom pilot cuts water use by 40%',
    'Some Riverloom factories cut water use by 40%',
    'Riverloom cut water use at half of its factories',
    'East and West cut water use by 40%',                   // each or combined?
    'Riverloom cut water use by 40% after a pilot at East', // whose change?
    'East cut water use by 40% while West use rose',
    'East used 40% less water and doubled output',
    'East water use rose -40%',
    'East used 40% less water than Northloom',              // comparison, not change
    'Riverloom cut water use by 5% thanks to new machines', // cause is not in the records
    'Riverloom cut water use by 5%, led by East',
    "Riverloom's new dyeing system cut water use by 5%",
    'Riverloom customers cut water use by 5%',
    'Riverloom cut drinking water use by 5%',               // part of water use
    'Riverloom cut water use by 5% in December',
    'East water use per metre and overall fell by 40%',     // two measures
  ];
  for (const text of bad) {
    const parsed = parse(text);
    assert.equal(parsed.valid, false, String(text).slice(0, 80));
    assert.ok(parsed.issue);
    const result = evaluate(parsed, at0859);
    assert.equal(result.status, 'unknown');
    assert.equal(result.reason, parsed.issue);
  }
});

test('08:50: East intensity holds, company total stays unknown', () => {
  const east = check('East cut water use per metre by 40%', at0850);
  assert.equal(east.status, 'supported');
  assert.match(east.formula, /5,000 L ÷ 100 m = 50 L\/m.*6,000 L ÷ 200 m = 30 L\/m.*= −40%/);
  assert.match(east.sentence, /East's water use per metre fell 40%.*East's total water use rose 20%/);
  assert.equal(east.missing, '');

  const company = check('Riverloom cut water use by 40% across its factories.', at0850);
  assert.equal(company.status, 'unknown');
  assert.equal(company.condition, 'West P2 = 0.6 × West P1 − 3,000 L');
  assert.equal(company.missing, 'West P1 water use and West P2 water use');
  assert.match(company.sentence, /^The change in Riverloom's total water use is not established because West water use is missing\./);
  assert.equal(check('Riverloom cut water use', at0850).condition, 'West P2 < West P1 − 1,000 L');
  assert.equal(check('Riverloom cut water use by at least 40%', at0850).condition, 'West P2 ≤ 0.6 × West P1 − 3,000 L');
  assert.equal(check('Riverloom cut water use by up to 40%', at0850).condition,
    'West P2 ≥ 0.6 × West P1 − 3,000 L and West P2 < West P1 − 1,000 L');
});

test('08:56, 08:59 and the judge edit', () => {
  assert.equal(status('Riverloom cut water use by 20%', at0856), 'supported');
  assert.equal(status('Riverloom cut water use by 20%', at0859), 'contradicted');
  const corrected = check('Riverloom cut water use by 5%', at0859);
  assert.equal(corrected.status, 'supported');
  assert.equal(corrected.percentChange, -5);
  assert.match(corrected.sentence, /Riverloom's total water use fell 5% \(20,000 L to 19,000 L\)/);
  const edited = check('Riverloom cut water use by 5%', modified);
  assert.equal(edited.status, 'contradicted');
  assert.equal(edited.percentChange, 0);
  assert.match(edited.sentence, /was unchanged \(20,000 L to 20,000 L\)/);
  assert.equal(status('Riverloom water use was unchanged', modified), 'supported');
  assert.equal(status('Riverloom cut water use', modified), 'contradicted');
});

test('editing scope or metric changes the verdict', () => {
  const expected = [
    ['east', 'intensity', 'supported'], ['company', 'intensity', 'unknown'],
    ['west', 'intensity', 'unknown'], ['each', 'intensity', 'unknown'],
    ['east', 'total', 'contradicted'], ['company', 'total', 'contradicted'],
    ['west', 'total', 'contradicted'], ['each', 'total', 'contradicted'],
  ];
  for (const [scope, metric, want] of expected) {
    assert.equal(evaluate(claim(scope, metric, 'eq', 'down', 40), at0859).status, want, `${scope} ${metric}`);
  }
  const intensity = evaluate(claim('company', 'intensity', 'eq', 'down', 40), at0859);
  assert.equal(intensity.missing, 'West P1 cloth output and West P2 cloth output');
  assert.equal(status('East doubled output', at0850), 'supported');
  assert.equal(status('Riverloom doubled output', at0859), 'unknown');
});

test('each needs every site, and one failure is enough to contradict', () => {
  assert.equal(status('Each factory cut water use', at0850), 'contradicted');
  assert.equal(status('Each factory cut water use per metre by 40%', at0850), 'unknown');
  assert.equal(status('Each factory cut water use', { ...at0859, east2: 4000 }), 'supported');
});

test('threshold edges', () => {
  const run = (op, percent, data = at0859, strict) =>
    evaluate({ ...claim('company', 'total', op, 'down', percent), ...(strict && { strict }) }, data).status;
  assert.equal(run('gte', 5), 'supported');
  assert.equal(run('gte', 5.0001), 'contradicted');
  assert.equal(run('gte', 5, at0859, true), 'contradicted');
  assert.equal(run('lte', 5), 'supported');
  assert.equal(run('lte', 4.9999), 'contradicted');
  assert.equal(run('lte', 5, at0859, true), 'contradicted');
  assert.equal(run('lte', 5, modified), 'contradicted'); // no cut at all is not "a cut of up to 5%"
  assert.equal(run('lte', 5, { ...modified, west2: 15000 }), 'contradicted');
});

test('arithmetic is exact where floating point is not', () => {
  const one = (east1, east2, percent, direction = 'down') =>
    evaluate(claim('east', 'total', 'eq', direction, percent), { ...at0850, east1, east2 });
  assert.equal(one(0.3, 0.27, 10).status, 'supported');
  assert.equal(one(1, 1.1, 10, 'up').status, 'supported');
  assert.equal(one(3, 2, 33.33).status, 'contradicted');
  assert.match(one(3, 2, 33.33).reason, /about 33\.333%/);
  assert.match(one(3, 2, 33.33).formula, /≈ −33\.33%/);
  assert.equal(one(1e21, 5e20, 50).status, 'supported');
  const sum = evaluate(claim('company', 'total', 'direction', 'flat'), { ...at0850, east1: 0.1, west1: 0.2, east2: 0.3, west2: 0 });
  assert.equal(sum.status, 'supported');
});

test('partial, zero, impossible and malformed inputs', () => {
  assert.equal(check('Riverloom cut water use by at least 40%', { ...at0850, west1: 15000 }).condition, 'West P2 ≤ 6,000 L');
  assert.equal(check('Riverloom cut water use by 40%', { ...at0850, west2: 13000 }).condition, '13,000 L = 0.6 × West P1 − 3,000 L');
  assert.equal(status('Riverloom cut water use', { ...at0850, west1: 500 }), 'contradicted'); // West P2 would be negative
  assert.equal(status('Riverloom cut water use by 150%', at0850), 'contradicted');
  assert.equal(status('Riverloom cut water use by 100%', at0850), 'contradicted'); // East alone still uses water
  assert.equal(check('Riverloom cut water use by up to 110%', at0850).condition,
    'West P2 ≥ −0.1 × West P1 − 6,500 L and West P2 < West P1 − 1,000 L');
  assert.equal(status('East cut water use per metre', { ...at0850, cloth2: 0 }), 'unknown');
  assert.equal(status('East water use rose 20%', { ...at0850, east1: 0 }), 'unknown');
  assert.equal(status('East water use rose', { ...at0850, east1: 0 }), 'supported');
  for (const west2 of [-1, NaN, Infinity, '13000']) {
    const bad = check('Riverloom cut water use by 5%', { ...at0859, west2 });
    assert.equal(bad.status, 'unknown');
    assert.match(bad.reason, /West P2/);
  }
  assert.equal(evaluate(null, at0850).status, 'unknown');
  assert.equal(evaluate(claim('company', 'total', 'eq', 'down', null), at0859).status, 'unknown');
  assert.equal(check('Riverloom cut water use', undefined).status, 'unknown');
});

test('every result has the agreed string fields and leaves inputs alone', () => {
  const data = Object.freeze({ ...at0859 });
  for (const scope of ['company', 'east', 'west', 'each']) for (const metric of ['total', 'intensity', 'output']) {
    for (const op of ['eq', 'gte', 'lte', 'direction']) for (const direction of ['down', 'up', 'flat']) {
      const r = evaluate(Object.freeze(claim(scope, metric, op, direction, op === 'direction' ? null : 5)), data);
      assert.ok(['supported', 'contradicted', 'unknown'].includes(r.status));
      for (const key of ['reason', 'sentence', 'formula', 'missing']) assert.equal(typeof r[key], 'string');
      assert.ok(r.reason && r.sentence);
      assert.doesNotMatch(JSON.stringify(r), /undefined|NaN|\[object/);
    }
  }
});
