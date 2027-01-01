'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const EVIDENCE_PATH = path.join(__dirname, 'evidence.js');
const EVIDENCE_CODE = fs.readFileSync(EVIDENCE_PATH, 'utf8');

// Load directly in Node (also sets globalThis.RabbitEvidence).
const RabbitEvidence = require(EVIDENCE_PATH);

function loadInBrowserSandbox() {
  const sandbox = {};
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(EVIDENCE_CODE, sandbox, { filename: 'evidence.js' });
  return sandbox;
}

const EXPECTED_SOURCE_KEYS = ['id', 'title', 'kind', 'quote', 'note', 'parent', 'stale'];
const EXPECTED_DATA_KEYS = ['east1', 'east2', 'cloth1', 'cloth2', 'west1', 'west2'];

function assertValidSnapshotShape(snap) {
  assert.deepStrictEqual(Object.keys(snap), ['data', 'sources']);
  assert.deepStrictEqual(Object.keys(snap.data), EXPECTED_DATA_KEYS);
  assert.ok(Array.isArray(snap.sources));

  const seenIds = new Set();
  for (const src of snap.sources) {
    assert.deepStrictEqual(Object.keys(src), EXPECTED_SOURCE_KEYS);
    assert.equal(typeof src.id, 'string');
    assert.ok(src.id.length > 0);
    assert.ok(!seenIds.has(src.id), `duplicate source id: ${src.id}`);
    seenIds.add(src.id);

    assert.equal(typeof src.title, 'string');
    assert.ok(src.title.length > 0);
    assert.equal(typeof src.kind, 'string');
    assert.ok(src.kind.length > 0);
    assert.equal(typeof src.quote, 'string');
    assert.ok(src.quote.length > 0);
    assert.equal(typeof src.note, 'string');
    assert.ok(src.note.length > 0);
    assert.ok(src.parent === null || typeof src.parent === 'string');
    assert.equal(typeof src.stale, 'boolean');
  }

  for (const src of snap.sources) {
    if (src.parent !== null) {
      assert.notEqual(src.parent, src.id, 'source cannot reference itself');
      assert.ok(seenIds.has(src.parent), `parent ${src.parent} must exist in snapshot`);
    }
  }
}

test('loads cleanly as a dependency-free browser script exposing globalThis.RabbitEvidence', () => {
  const sandbox = loadInBrowserSandbox();
  assert.deepStrictEqual(Object.keys(sandbox), ['globalThis', 'RabbitEvidence']);
  assert.deepStrictEqual(Object.keys(sandbox.RabbitEvidence), ['snapshot']);
  assert.equal(typeof sandbox.RabbitEvidence.snapshot, 'function');

  // Browser sandbox output matches Node-loaded output for every edition/expert combo.
  for (const edition of [0, 1, 2]) {
    for (const expert of [false, true]) {
      const browserSnap = JSON.parse(
        JSON.stringify(sandbox.RabbitEvidence.snapshot(edition, expert))
      );
      const nodeSnap = RabbitEvidence.snapshot(edition, expert);
      assert.deepStrictEqual(browserSnap, nodeSnap);
    }
  }

  assert.throws(
    () => sandbox.RabbitEvidence.snapshot(99),
    (err) => err && err.name === 'RangeError'
  );

  // Node load also sets globalThis.RabbitEvidence.
  assert.strictEqual(globalThis.RabbitEvidence, RabbitEvidence);
  assert.deepStrictEqual(Object.keys(globalThis.RabbitEvidence), ['snapshot']);
});

test('edition 0 (08:50): five reports referencing one pilot, two East records, no West or future evidence', () => {
  const snap = RabbitEvidence.snapshot(0);
  assertValidSnapshotShape(snap);

  assert.deepStrictEqual(snap.data, {
    east1: 5000,
    east2: 6000,
    cloth1: 100,
    cloth2: 200,
    west1: null,
    west2: null
  });

  // East intensity: 50 -> 30 L/m (-40%), East volume: 5,000 -> 6,000 L (+20%).
  assert.equal(snap.data.east1 / snap.data.cloth1, 50);
  assert.equal(snap.data.east2 / snap.data.cloth2, 30);

  const pilots = snap.sources.filter((s) => s.kind === 'pilot');
  const reports = snap.sources.filter((s) => s.kind === 'report');
  const records = snap.sources.filter((s) => s.kind === 'record');

  assert.equal(pilots.length, 1);
  assert.equal(pilots[0].id, 'pilot-east');
  assert.equal(pilots[0].parent, null);

  assert.equal(reports.length, 5);
  assert.deepStrictEqual(
    reports.map((r) => r.id),
    ['story-1', 'story-2', 'story-3', 'story-4', 'story-5']
  );
  for (const report of reports) {
    assert.equal(report.parent, pilots[0].id);
    assert.equal(report.stale, false);
    assert.match(report.quote, /40%/);
    assert.match(report.quote, /50 L\/m/);
    assert.match(report.quote, /30 L\/m/);
  }

  assert.equal(records.length, 2);
  assert.deepStrictEqual(
    records.map((r) => r.id),
    ['east-water', 'east-cloth']
  );
  assert.match(records[0].quote, /5,000 L/);
  assert.match(records[0].quote, /6,000 L/);
  assert.match(records[1].quote, /100 m/);
  assert.match(records[1].quote, /200 m/);
  assert.match(pilots[0].quote, /50 L\/m/);
  assert.match(pilots[0].quote, /30 L\/m/);

  assert.equal(snap.sources.length, 8);
  assert.ok(snap.sources.every((s) => s.stale === false));

  // No future evidence (08:56 or 08:59) even when expert=true.
  const snapExpert = RabbitEvidence.snapshot(0, true);
  assert.deepStrictEqual(snapExpert, snap);

  const combinedText = snap.sources
    .map((s) => `${s.id} ${s.title} ${s.quote} ${s.note}`)
    .join('\n');
  for (const forbidden of [
    '08:56',
    '08:59',
    '15,000',
    '10,000',
    '13,000',
    '16,000',
    '19,000',
    'west-water',
    'west-correction',
    'uni-letter',
    'correction',
    'superseded',
    'university',
    'Northvale'
  ]) {
    assert.ok(
      !combinedText.toLowerCase().includes(forbidden.toLowerCase()),
      `edition 0 leaked future token: ${forbidden}`
    );
  }
});

test('edition 1 (08:56): adds active West water log (15,000 -> 10,000 L) with no 08:59 evidence', () => {
  const snap = RabbitEvidence.snapshot(1);
  assertValidSnapshotShape(snap);

  assert.deepStrictEqual(snap.data, {
    east1: 5000,
    east2: 6000,
    cloth1: 100,
    cloth2: 200,
    west1: 15000,
    west2: 10000
  });

  // Combined volume at 08:56: 20,000 -> 16,000 L (-20%).
  const totalP1 = snap.data.east1 + snap.data.west1;
  const totalP2 = snap.data.east2 + snap.data.west2;
  assert.equal(totalP1, 20000);
  assert.equal(totalP2, 16000);

  assert.equal(snap.sources.length, 9);
  assert.equal(snap.sources.filter((s) => s.kind === 'report').length, 5);
  assert.equal(snap.sources.filter((s) => s.kind === 'pilot').length, 1);

  const westLog = snap.sources.find((s) => s.id === 'west-water');
  assert.ok(westLog);
  assert.equal(westLog.kind, 'record');
  assert.equal(westLog.parent, null);
  assert.equal(westLog.stale, false);
  assert.match(westLog.quote, /15,000 L/);
  assert.match(westLog.quote, /10,000 L/);

  assert.ok(snap.sources.every((s) => s.stale === false));

  // No 08:59 evidence (correction or university letter) even when expert=true.
  const snapExpert = RabbitEvidence.snapshot(1, true);
  assert.deepStrictEqual(snapExpert, snap);

  const combinedText = snap.sources
    .map((s) => `${s.id} ${s.title} ${s.quote} ${s.note}`)
    .join('\n');
  for (const forbidden of [
    '08:59',
    '13,000',
    '19,000',
    'west-correction',
    'uni-letter',
    'correction',
    'superseded',
    'university',
    'Northvale',
    'bypass'
  ]) {
    assert.ok(
      !combinedText.toLowerCase().includes(forbidden.toLowerCase()),
      `edition 1 leaked future token: ${forbidden}`
    );
  }
});

test('edition 2 (08:59): explicit correction updates West P2 to 13,000 L and marks prior West log stale', () => {
  const snap = RabbitEvidence.snapshot(2);
  assertValidSnapshotShape(snap);

  assert.deepStrictEqual(snap.data, {
    east1: 5000,
    east2: 6000,
    cloth1: 100,
    cloth2: 200,
    west1: 15000,
    west2: 13000
  });

  // Combined volume at 08:59: 20,000 -> 19,000 L (-5%).
  const totalP1 = snap.data.east1 + snap.data.west1;
  const totalP2 = snap.data.east2 + snap.data.west2;
  assert.equal(totalP1, 20000);
  assert.equal(totalP2, 19000);

  assert.equal(snap.sources.length, 10);
  assert.equal(snap.sources.filter((s) => s.kind === 'report').length, 5);
  assert.equal(snap.sources.filter((s) => s.kind === 'pilot').length, 1);

  const westLog = snap.sources.find((s) => s.id === 'west-water');
  const correction = snap.sources.find((s) => s.id === 'west-correction');
  const uniLetter = snap.sources.find((s) => s.id === 'uni-letter');

  assert.ok(westLog);
  assert.equal(westLog.stale, true);

  assert.ok(correction);
  assert.equal(correction.kind, 'correction');
  assert.equal(correction.parent, 'west-water');
  assert.equal(correction.stale, false);
  assert.match(correction.quote, /10,000 L/);
  assert.match(correction.quote, /13,000 L/);
  assert.match(correction.quote, /15,000 L/);

  // Only the superseded West log is stale.
  const staleIds = snap.sources.filter((s) => s.stale).map((s) => s.id);
  assert.deepStrictEqual(staleIds, ['west-water']);

  // Default expert=false excludes the optional university letter.
  assert.equal(uniLetter, undefined);
  assert.deepStrictEqual(RabbitEvidence.snapshot(2, false), snap);
});

test('edition 2 (08:59, expert=true): includes optional university confirmation letter for East output alone', () => {
  const base = RabbitEvidence.snapshot(2, false);
  const expert = RabbitEvidence.snapshot(2, true);
  assertValidSnapshotShape(expert);

  assert.deepStrictEqual(expert.data, base.data);
  assert.equal(expert.sources.length, base.sources.length + 1);

  const uniLetter = expert.sources.find((s) => s.id === 'uni-letter');
  assert.ok(uniLetter);
  assert.equal(uniLetter.kind, 'letter');
  assert.equal(uniLetter.parent, null);
  assert.equal(uniLetter.stale, false);
  assert.match(uniLetter.quote, /100 m/);
  assert.match(uniLetter.quote, /200 m/);
  assert.match(uniLetter.quote, /East Mill/);
  assert.match(uniLetter.quote, /cannot verify company-wide water intensity/i);
});

test('returns fresh defensive copies so caller edits never mutate internal fixtures', () => {
  const first = RabbitEvidence.snapshot(2, true);
  first.data.west2 = 14000;
  first.sources[0].stale = true;
  first.sources.pop();

  const second = RabbitEvidence.snapshot(2, true);
  assert.equal(second.data.west2, 13000);
  assert.equal(second.sources[0].stale, false);
  assert.equal(second.sources.length, 11);
});

test('rejects invalid edition inputs', () => {
  for (const invalid of [-1, 3, 1.5, NaN, '0', '2', null, undefined, {}]) {
    assert.throws(() => RabbitEvidence.snapshot(invalid), RangeError);
  }
});
