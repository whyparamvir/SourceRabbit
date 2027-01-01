'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const generate = require('./chronology.cjs');

const EXPECTED_KEYS = ['east1', 'east2', 'west1', 'west2'];
const EVENT_KEYS = [
  'id',
  'available',
  'kind',
  'site',
  'period',
  'unit',
  'days',
  'value',
  'supersedes',
  'parent',
];
const VALID_KINDS = new Set(['report', 'meter', 'letter']);
const VALID_SITES = new Set(['east', 'west']);
const VALID_PERIODS = new Set(['P1', 'P2']);
const VALID_UNITS = new Set(['L', 'm']);

function slotKey(site, period) {
  return `${site}${period === 'P1' ? '1' : '2'}`;
}

test('export contract and basic schema', () => {
  assert.equal(typeof generate, 'function');
  assert.equal(generate.name, 'generate');

  const out = generate(0);
  assert.deepEqual(Object.keys(out).sort(), ['asOf', 'events', 'expected']);
  assert.equal(typeof out.asOf, 'number');
  assert.ok(Number.isInteger(out.asOf) && out.asOf >= 0);
  assert.ok(Array.isArray(out.events));
  assert.deepEqual(Object.keys(out.expected), EXPECTED_KEYS);

  for (const k of EXPECTED_KEYS) {
    const v = out.expected[k];
    assert.ok(v === null || (typeof v === 'number' && Number.isFinite(v) && v > 0));
  }

  for (const ev of out.events) {
    assert.deepEqual(Object.keys(ev), EVENT_KEYS);
  }
});

test('determinism, isolation, and seed input types', () => {
  const a1 = generate(42);
  const b1 = generate(98765);
  const a2 = generate(42);
  assert.deepEqual(a1, a2);
  assert.notDeepEqual(a1, b1);

  // Mutating returned objects must not leak into subsequent calls
  if (a1.events.length > 0) a1.events[0].value = -999;
  a1.events.push({ mutated: true });
  a1.expected.east1 = -1;
  assert.deepEqual(generate(42), a2);

  // Zero, negative zero, negative integers, large safe integers, floats, bigints, strings
  assert.deepEqual(generate(0), generate(-0));
  assert.deepEqual(generate(-17), generate(-17));
  assert.deepEqual(generate(Number.MAX_SAFE_INTEGER), generate(Number.MAX_SAFE_INTEGER));
  assert.deepEqual(generate(3.14159), generate(3.14159));
  assert.deepEqual(generate(123456789012345678901n), generate(123456789012345678901n));
  assert.deepEqual(generate('ps03-case-a'), generate('ps03-case-a'));
  assert.deepEqual(generate(''), generate(''));

  // Distinct seed types and values must not collide
  assert.notDeepEqual(generate(0), generate(1));
  assert.notDeepEqual(generate(0), generate('0'));
  assert.notDeepEqual(generate(0), generate(0n));
  assert.notDeepEqual(generate(1), generate(-1));
  assert.notDeepEqual(generate('seed-a'), generate('seed-b'));

  // Invalid seeds throw TypeError
  for (const bad of [undefined, null, NaN, Infinity, -Infinity, true, false, {}, [], () => {}]) {
    assert.throws(() => generate(bad), TypeError);
  }
});

test('invariants and meaningful variability across 100,000 seeds', () => {
  const TOTAL_SEEDS = 100000;

  const maskCounts = new Uint32Array(16);
  const lengthSet = new Set();
  const distinctValues = new Set();
  const distinctIncompatDays = new Set();
  const fingerprints = new Set();

  let emptyStreamCount = 0;
  let maxLen = 0;
  let activeDepth0 = 0;
  let activeDepth1 = 0;
  let activeDepth2 = 0;
  let activeDepth3 = 0;
  let retractionChainCount = 0;
  let upwardCorrCount = 0;
  let downwardCorrCount = 0;
  let futureCorrCount = 0;
  let futureExactPlusOneCount = 0;
  let activeExactAsOfCount = 0;
  let outOfOrderCorrCount = 0;

  let aliasFanout3Plus = 0;
  let aliasFanout5Plus = 0;
  let parentChainDepth2Plus = 0;
  let parentChainDepth3Plus = 0;
  let unitMConfirmLetterCount = 0;

  let lateStaleEventCount = 0;
  let lateStaleMultiSlotCount = 0;
  let lateStaleChainedCount = 0;

  let missingEmptySlot = 0;
  let missingFutureOnlyTrap = 0;
  let missingReportOnlyTrap = 0;
  let missingUnitMTrap = 0;
  let missingIncompatTrap = 0;
  let missingMultiTrap = 0;

  let incompatAfterValidCount = 0;
  let unitMAfterValidCount = 0;
  let decimalValueCount = 0;

  let fullCombinedDown = 0;
  let fullCombinedUp = 0;
  let fullCombinedFlat = 0;
  let fullEastUpWestDown = 0;
  let fullEastDownWestUp = 0;

  let scaleSmall = 0;
  let scaleMid = 0;
  let scaleLarge = 0;

  let orderAsc = 0;
  let orderDesc = 0;
  let orderUnsorted = 0;

  for (let seed = 0; seed < TOTAL_SEEDS; seed++) {
    const res = generate(seed);
    const { events, asOf, expected } = res;

    // Top-level checks
    assert.equal(typeof asOf, 'number');
    assert.ok(Number.isInteger(asOf) && asOf >= 0, `seed ${seed}: invalid asOf ${asOf}`);
    assert.ok(Array.isArray(events), `seed ${seed}: events must be array`);

    if (asOf < 200) scaleSmall++;
    else if (asOf <= 1000) scaleMid++;
    else scaleLarge++;

    lengthSet.add(events.length);
    if (events.length === 0) emptyStreamCount++;
    if (events.length > maxLen) maxLen = events.length;

    // Mask and expected checks
    let mask = 0;
    for (let i = 0; i < 4; i++) {
      const k = EXPECTED_KEYS[i];
      const v = expected[k];
      if (v !== null) {
        assert.ok(typeof v === 'number' && Number.isFinite(v) && v > 0, `seed ${seed}: invalid expected.${k}`);
        mask |= (1 << i);
        distinctValues.add(v);
        if (!Number.isInteger(v)) decimalValueCount++;
      }
    }
    maskCounts[mask]++;

    if (mask === 0b1111) {
      const p1 = expected.east1 + expected.west1;
      const p2 = expected.east2 + expected.west2;
      if (p2 < p1) fullCombinedDown++;
      else if (p2 > p1) fullCombinedUp++;
      else fullCombinedFlat++;

      if (expected.east2 > expected.east1 && expected.west2 < expected.west1) fullEastUpWestDown++;
      if (expected.east2 < expected.east1 && expected.west2 > expected.west1) fullEastDownWestUp++;
    }

    // Build index and validate per-event schema + unique IDs
    const byId = new Map();
    const indexById = new Map();
    let isAsc = true;
    let isDesc = true;

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      assert.equal(typeof ev.id, 'string');
      assert.ok(ev.id.length > 0, `seed ${seed}: empty id`);
      assert.ok(!byId.has(ev.id), `seed ${seed}: duplicate id ${ev.id}`);
      byId.set(ev.id, ev);
      indexById.set(ev.id, i);

      assert.ok(Number.isInteger(ev.available) && ev.available >= 0, `seed ${seed}: bad available`);
      assert.ok(VALID_KINDS.has(ev.kind), `seed ${seed}: bad kind ${ev.kind}`);
      assert.ok(VALID_SITES.has(ev.site), `seed ${seed}: bad site ${ev.site}`);
      assert.ok(VALID_PERIODS.has(ev.period), `seed ${seed}: bad period ${ev.period}`);
      assert.ok(VALID_UNITS.has(ev.unit), `seed ${seed}: bad unit ${ev.unit}`);
      assert.ok(Number.isInteger(ev.days) && ev.days > 0, `seed ${seed}: bad days ${ev.days}`);
      assert.ok(typeof ev.value === 'number' && Number.isFinite(ev.value) && ev.value > 0, `seed ${seed}: bad value`);
      assert.ok(ev.supersedes === null || typeof ev.supersedes === 'string');
      assert.ok(ev.parent === null || typeof ev.parent === 'string');

      if (ev.days !== 30) distinctIncompatDays.add(ev.days);
      if (i > 0) {
        if (events[i].available < events[i - 1].available) isAsc = false;
        if (events[i].available > events[i - 1].available) isDesc = false;
      }
    }

    if (events.length >= 4) {
      if (isAsc && !isDesc) orderAsc++;
      else if (isDesc && !isAsc) orderDesc++;
      else if (!isAsc && !isDesc) orderUnsorted++;
    }

    // Referential integrity, acyclicity, non-branching supersedes, and per-slot tracking
    const supersededAll = new Set();
    const supersededAvail = new Set();
    const parentChildrenCount = new Map();

    const slotEvents = { east1: [], east2: [], west1: [], west2: [] };
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      slotEvents[slotKey(ev.site, ev.period)].push(ev);

      if (ev.supersedes !== null) {
        const target = byId.get(ev.supersedes);
        assert.ok(target, `seed ${seed}: dangling supersedes ${ev.supersedes}`);
        assert.equal(ev.kind, 'letter', `seed ${seed}: only letter may supersede`);
        assert.notEqual(target.kind, 'report', `seed ${seed}: cannot supersede report`);
        assert.ok(ev.available > target.available, `seed ${seed}: supersedes must be strictly later`);
        assert.equal(ev.site, target.site);
        assert.equal(ev.period, target.period);
        assert.equal(ev.unit, target.unit);
        assert.equal(ev.days, target.days);
        assert.notEqual(ev.value, target.value, `seed ${seed}: correction must change value`);
        assert.ok(!supersededAll.has(ev.supersedes), `seed ${seed}: branching supersedes on ${ev.supersedes}`);
        supersededAll.add(ev.supersedes);

        if (ev.available <= asOf) {
          supersededAvail.add(ev.supersedes);
          if (ev.unit === 'L' && ev.days === 30) {
            if (ev.value > target.value) upwardCorrCount++;
            else downwardCorrCount++;
            if (indexById.get(ev.id) < indexById.get(target.id)) outOfOrderCorrCount++;
          }
        } else if (ev.unit === 'L' && ev.days === 30) {
          futureCorrCount++;
          if (ev.available === asOf + 1) futureExactPlusOneCount++;
        }
      }

      if (ev.parent !== null) {
        const target = byId.get(ev.parent);
        assert.ok(target, `seed ${seed}: dangling parent ${ev.parent}`);
        assert.notEqual(ev.kind, 'meter', `seed ${seed}: meter must have parent=null`);
        assert.ok(ev.available >= target.available, `seed ${seed}: child predates parent`);
        assert.equal(ev.site, target.site);
        assert.equal(ev.period, target.period);
        assert.equal(ev.unit, target.unit);
        assert.equal(ev.days, target.days);
        if (ev.kind === 'letter') {
          assert.equal(ev.unit, 'm');
          assert.equal(ev.supersedes, null);
          assert.equal(target.kind, 'meter');
          assert.equal(ev.value, target.value);
          unitMConfirmLetterCount++;
        }
        parentChildrenCount.set(ev.parent, (parentChildrenCount.get(ev.parent) || 0) + 1);
      }

      // Acyclicity checks (bounded by events.length)
      let cur = ev;
      let steps = 0;
      while (cur.supersedes !== null) {
        cur = byId.get(cur.supersedes);
        steps++;
        assert.ok(steps <= events.length, `seed ${seed}: supersedes cycle`);
      }

      cur = ev;
      let pDepth = 0;
      while (cur.parent !== null) {
        cur = byId.get(cur.parent);
        pDepth++;
        assert.ok(pDepth <= events.length, `seed ${seed}: parent cycle`);
      }
      if (pDepth >= 2) parentChainDepth2Plus++;
      if (pDepth >= 3) parentChainDepth3Plus++;
    }

    for (const c of parentChildrenCount.values()) {
      if (c >= 3) aliasFanout3Plus++;
      if (c >= 5) aliasFanout5Plus++;
    }

    // Per-slot structural invariants and feature telemetry
    for (let s = 0; s < 4; s++) {
      const k = EXPECTED_KEYS[s];
      const exp = expected[k];
      const list = slotEvents[k];

      let availValidMeters = 0;
      let availValidLetters = 0;
      let activeHead = null;
      let activeCount = 0;
      let availReports = 0;
      let availUnitM = 0;
      let availIncompat = 0;
      let futureValidMeters = 0;
      let maxIncompatAvail = -1;
      let maxUnitMAvail = -1;

      for (let i = 0; i < list.length; i++) {
        const ev = list[i];
        const isAvail = ev.available <= asOf;
        const isValidScope = ev.unit === 'L' && ev.days === 30;

        if (isAvail && isValidScope) {
          if (ev.kind === 'meter') {
            assert.equal(ev.supersedes, null);
            availValidMeters++;
            if (!supersededAvail.has(ev.id)) {
              activeCount++;
              activeHead = ev;
            }
          } else if (ev.kind === 'letter') {
            // No ambiguous standalone L/30 letter without supersedes
            assert.notEqual(ev.supersedes, null, `seed ${seed}: standalone L/30 letter`);
            availValidLetters++;
            if (!supersededAvail.has(ev.id)) {
              activeCount++;
              activeHead = ev;
            }
          } else {
            availReports++;
          }
        } else if (!isAvail && isValidScope && ev.kind === 'meter') {
          futureValidMeters++;
          if (ev.available === asOf + 1) futureExactPlusOneCount++;
        } else if (isAvail && ev.unit === 'm' && ev.kind === 'meter') {
          availUnitM++;
          if (ev.available > maxUnitMAvail) maxUnitMAvail = ev.available;
        } else if (isAvail && ev.unit === 'L' && ev.days !== 30 && ev.kind === 'meter') {
          availIncompat++;
          if (ev.available > maxIncompatAvail) maxIncompatAvail = ev.available;
        }
      }

      if (exp === null) {
        assert.equal(availValidMeters, 0, `seed ${seed}: null ${k} must have no available L/30 meter`);
        assert.equal(availValidLetters, 0, `seed ${seed}: null ${k} must have no available L/30 letter`);
        assert.equal(activeCount, 0);

        if (list.length === 0) missingEmptySlot++;
        let trapKinds = 0;
        if (futureValidMeters > 0) { missingFutureOnlyTrap++; trapKinds++; }
        if (availReports > 0) { missingReportOnlyTrap++; trapKinds++; }
        if (availUnitM > 0) { missingUnitMTrap++; trapKinds++; }
        if (availIncompat > 0) { missingIncompatTrap++; trapKinds++; }
        if (trapKinds >= 3) missingMultiTrap++;
      } else {
        // Conflict-free witness check: exactly 1 base meter and 1 unsuperseded active record matching expected
        assert.equal(availValidMeters, 1, `seed ${seed}: present ${k} must have exactly 1 base meter`);
        assert.equal(activeCount, 1, `seed ${seed}: present ${k} must have exactly 1 active record`);
        assert.equal(activeHead.value, exp, `seed ${seed}: active witness value mismatch for ${k}`);

        if (activeHead.available === asOf) activeExactAsOfCount++;
        if (maxIncompatAvail > activeHead.available) incompatAfterValidCount++;
        if (maxUnitMAvail > activeHead.available) unitMAfterValidCount++;

        if (availValidLetters === 0) activeDepth0++;
        else if (availValidLetters === 1) activeDepth1++;
        else if (availValidLetters === 2) {
          activeDepth2++;
          const base = byId.get(byId.get(activeHead.supersedes).supersedes);
          if (base && base.value === activeHead.value) retractionChainCount++;
        } else if (availValidLetters === 3) activeDepth3++;

        // Count late stale copies for this slot
        if (availValidLetters >= 1) {
          let lateStaleHere = 0;
          for (let i = 0; i < list.length; i++) {
            const ev = list[i];
            if (
              ev.kind === 'report' &&
              ev.unit === 'L' &&
              ev.days === 30 &&
              ev.available > activeHead.available &&
              ev.available <= asOf &&
              ev.parent !== null &&
              ev.value !== activeHead.value
            ) {
              // Follow parent chain to confirm root is a superseded record
              let root = ev;
              let hops = 0;
              while (root.parent !== null) {
                root = byId.get(root.parent);
                hops++;
              }
              if (supersededAvail.has(root.id)) {
                lateStaleEventCount++;
                lateStaleHere++;
                if (hops >= 2) lateStaleChainedCount++;
              }
            }
          }
          if (lateStaleHere >= 2) lateStaleMultiSlotCount++;
        }
      }
    }

    // Stream fingerprint for uniqueness check
    const firstId = events.length > 0 ? events[0].id : '-';
    const lastId = events.length > 0 ? events[events.length - 1].id : '-';
    const fp = `${asOf}|${expected.east1}|${expected.east2}|${expected.west1}|${expected.west2}|${events.length}|${firstId}|${lastId}`;
    fingerprints.add(fp);
  }

  // Meaningful variability assertions across 100k seeds
  assert.ok(fingerprints.size >= 99900, `expected >=99900 unique fingerprints, got ${fingerprints.size}`);
  assert.ok(lengthSet.size >= 35, `expected >=35 distinct stream lengths, got ${lengthSet.size}`);
  assert.ok(emptyStreamCount >= 50, `expected empty stream edge cases, got ${emptyStreamCount}`);
  assert.ok(maxLen >= 40, `expected large streams up to >=40 events, got ${maxLen}`);

  // All 16 scope presence/absence bitmasks well-represented
  for (let m = 0; m < 16; m++) {
    assert.ok(maskCounts[m] >= 1500, `scope mask ${m.toString(2).padStart(4, '0')} too rare: ${maskCounts[m]}`);
  }

  // Correction precedence variety
  assert.ok(activeDepth0 >= 50000);
  assert.ok(activeDepth1 >= 50000);
  assert.ok(activeDepth2 >= 15000);
  assert.ok(activeDepth3 >= 5000);
  assert.ok(retractionChainCount >= 1000, `expected retraction chains, got ${retractionChainCount}`);
  assert.ok(upwardCorrCount >= 40000);
  assert.ok(downwardCorrCount >= 40000);
  assert.ok(futureCorrCount >= 50000);
  assert.ok(futureExactPlusOneCount >= 20000);
  assert.ok(activeExactAsOfCount >= 10000);
  assert.ok(outOfOrderCorrCount >= 30000);

  // Alias and lineage variety
  assert.ok(aliasFanout3Plus >= 5000);
  assert.ok(aliasFanout5Plus >= 100);
  assert.ok(parentChainDepth2Plus >= 50000);
  assert.ok(parentChainDepth3Plus >= 10000);
  assert.ok(unitMConfirmLetterCount >= 25000);

  // Late stale copies
  assert.ok(lateStaleEventCount >= 50000);
  assert.ok(lateStaleMultiSlotCount >= 20000);
  assert.ok(lateStaleChainedCount >= 10000);

  // Incomplete scope mechanisms
  assert.ok(missingEmptySlot >= 10000);
  assert.ok(missingFutureOnlyTrap >= 30000);
  assert.ok(missingReportOnlyTrap >= 30000);
  assert.ok(missingUnitMTrap >= 25000);
  assert.ok(missingIncompatTrap >= 25000);
  assert.ok(missingMultiTrap >= 10000);

  // Incompatible periods & non-volume distractors
  assert.ok(distinctIncompatDays.size >= 12);
  for (const d of [7, 14, 15, 28, 29, 31, 60, 90]) {
    assert.ok(distinctIncompatDays.has(d), `missing incompatible days=${d}`);
  }
  assert.ok(incompatAfterValidCount >= 20000);
  assert.ok(unitMAfterValidCount >= 15000);

  // Value, arithmetic, scale, and ordering variability
  assert.ok(distinctValues.size >= 50000, `expected >=50000 distinct expected values, got ${distinctValues.size}`);
  assert.ok(decimalValueCount >= 5000);
  assert.ok(fullCombinedDown >= 10000);
  assert.ok(fullCombinedUp >= 10000);
  assert.ok(fullCombinedFlat >= 1500);
  assert.ok(fullEastUpWestDown >= 4000);
  assert.ok(fullEastDownWestUp >= 4000);

  assert.ok(scaleSmall >= 25000);
  assert.ok(scaleMid >= 30000);
  assert.ok(scaleLarge >= 20000);

  assert.ok(orderAsc >= 5000);
  assert.ok(orderDesc >= 5000);
  assert.ok(orderUnsorted >= 50000);
});
