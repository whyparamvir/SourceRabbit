'use strict';

const SLOTS = Object.freeze([
  Object.freeze({ key: 'east1', site: 'east', period: 'P1', bit: 1 }),
  Object.freeze({ key: 'east2', site: 'east', period: 'P2', bit: 2 }),
  Object.freeze({ key: 'west1', site: 'west', period: 'P1', bit: 4 }),
  Object.freeze({ key: 'west2', site: 'west', period: 'P2', bit: 8 }),
]);

const INCOMPATIBLE_DAYS = Object.freeze([
  1, 7, 7, 10, 14, 14, 15, 15, 20, 21, 28, 28, 29, 29, 31, 31, 45, 60, 60, 90, 90,
]);

const ID_PREFIXES = Object.freeze([
  'rec', 'ev', 'doc', 'src', 'log', 'ref', 'obs', 'item', 'entry', 'file', 'note', 'sig',
]);

// Cumulative weights out of 1000 covering all 16 presence masks of {east1,east2,west1,west2}.
const SCOPE_TABLE = Object.freeze([
  { mask: 0b1111, cum: 360 }, // full scope (all 4)
  { mask: 0b0011, cum: 445 }, // east1, east2 (PS03 08:50)
  { mask: 0b1100, cum: 520 }, // west1, west2
  { mask: 0b0111, cum: 580 }, // missing west2
  { mask: 0b1011, cum: 635 }, // missing west1
  { mask: 0b1101, cum: 690 }, // missing east2
  { mask: 0b1110, cum: 745 }, // missing east1
  { mask: 0b0101, cum: 780 }, // P1 only (east1, west1)
  { mask: 0b1010, cum: 815 }, // P2 only (east2, west2)
  { mask: 0b1001, cum: 840 }, // east1, west2
  { mask: 0b0110, cum: 865 }, // east2, west1
  { mask: 0b0001, cum: 890 }, // east1 only
  { mask: 0b0010, cum: 915 }, // east2 only
  { mask: 0b0100, cum: 940 }, // west1 only
  { mask: 0b1000, cum: 965 }, // west2 only
  { mask: 0b0000, cum: 1000 }, // none (all 4 null)
]);

const FLOAT_BUF = new ArrayBuffer(8);
const FLOAT_VIEW = new Float64Array(FLOAT_BUF);
const U32_VIEW = new Uint32Array(FLOAT_BUF);

function mix32(x) {
  x = (x + 0x9e3779b9) | 0;
  let z = x;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
  return (z ^ (z >>> 16)) >>> 0;
}

function createRng(seed) {
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  let s3 = 0;

  if (typeof seed === 'number') {
    if (!Number.isFinite(seed)) {
      throw new TypeError('seed must be a finite number, bigint, or string');
    }
    const normalized = seed === 0 ? 0 : seed;
    let lo;
    let hi;
    let tag;
    if (Number.isSafeInteger(normalized)) {
      lo = normalized >>> 0;
      hi = Math.floor(normalized / 4294967296) >>> 0;
      tag = 0x1f123bb5;
    } else {
      FLOAT_VIEW[0] = normalized;
      lo = U32_VIEW[0];
      hi = U32_VIEW[1];
      tag = 0x2e417c93;
    }
    s0 = mix32(tag ^ lo);
    s1 = mix32(s0 ^ hi ^ 0x9e3779b9);
    s2 = mix32(s1 ^ lo ^ 0x85ebca6b);
    s3 = mix32(s2 ^ hi ^ 0xc2b2ae35);
  } else if (typeof seed === 'string') {
    let h0 = 0x53545247;
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    let h3 = seed.length >>> 0;
    for (let i = 0; i < seed.length; i++) {
      const ch = seed.charCodeAt(i);
      h0 = Math.imul(h0 ^ ch, 0x01000193) >>> 0;
      h1 = mix32(h1 ^ (ch + Math.imul(i + 1, 0x9e3779b1)));
      h2 = Math.imul((h2 + ch + 1) | 0, 0x85ebca6b) >>> 0;
      h3 = (h3 ^ ((ch << (i & 15)) | (ch >>> (16 - (i & 15))))) >>> 0;
    }
    s0 = mix32(h0 ^ h3);
    s1 = mix32(h1 ^ h0);
    s2 = mix32(h2 ^ h1);
    s3 = mix32(h3 ^ h2);
  } else if (typeof seed === 'bigint') {
    let h0 = seed < 0n ? 0x4249474e : 0x42494750;
    let h1 = 0x9e3779b9;
    let h2 = 0x85ebca6b;
    let h3 = 0xc2b2ae35;
    let v = seed < 0n ? -seed : seed;
    let i = 0;
    do {
      const chunk = Number(v & 0xffffffffn) >>> 0;
      h0 = mix32(h0 ^ chunk);
      h1 = mix32(h1 ^ (chunk + i));
      h2 = Math.imul((h2 ^ chunk) + 1, 0x01000193) >>> 0;
      h3 = mix32(h3 ^ h0 ^ chunk);
      v >>= 32n;
      i++;
    } while (v > 0n);
    s0 = mix32(h0 ^ i);
    s1 = mix32(h1 ^ s0);
    s2 = mix32(h2 ^ s1);
    s3 = mix32(h3 ^ s2);
  } else {
    throw new TypeError('seed must be a finite number, bigint, or string');
  }

  let a = s0 | 0;
  let b = s1 | 0;
  let c = s2 | 0;
  let d = s3 | 0;

  function u32() {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return t >>> 0;
  }

  for (let i = 0; i < 15; i++) u32();

  function float() {
    return u32() / 4294967296;
  }

  function int(min, max) {
    if (max <= min) return min;
    const span = max - min + 1;
    return min + Math.floor((u32() / 4294967296) * span);
  }

  function chance(p) {
    return float() < p;
  }

  function pick(arr) {
    return arr[int(0, arr.length - 1)];
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = int(0, i);
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  return { u32, float, int, chance, pick, shuffle };
}

function pickScopeMask(rng) {
  const r = rng.int(0, 999);
  for (let i = 0; i < SCOPE_TABLE.length; i++) {
    if (r < SCOPE_TABLE[i].cum) return SCOPE_TABLE[i].mask;
  }
  return 0b1111;
}

// Returns `count` strictly increasing integers in [minVal, maxVal].
function pickStrictlyIncreasing(rng, count, minVal, maxVal, pinFirst, pinLast) {
  if (count <= 0) return [];
  const slack = (maxVal - minVal + 1) - count;
  if (slack < 0) {
    throw new Error('insufficient timestamp span for strictly increasing chain');
  }
  const offsets = new Array(count);
  for (let i = 0; i < count; i++) {
    if (i === 0 && pinFirst) {
      offsets[i] = 0;
    } else if (i === count - 1 && pinLast) {
      offsets[i] = slack;
    } else {
      offsets[i] = rng.int(0, slack);
    }
  }
  offsets.sort((x, y) => x - y);
  const out = new Array(count);
  for (let i = 0; i < count; i++) {
    out[i] = minVal + i + offsets[i];
  }
  return out;
}

function pickVolume(rng, regime) {
  if (regime === 0) {
    // Round hundreds or five-hundreds (PS03-like scale)
    return rng.chance(0.55) ? rng.int(2, 80) * 500 : rng.int(10, 400) * 100;
  }
  if (regime === 1) {
    // Arbitrary positive integers
    return rng.int(300, 95000);
  }
  if (regime === 2) {
    // Small or large scales
    return rng.chance(0.5) ? rng.int(25, 950) : rng.int(100000, 600000);
  }
  // Exact binary fractions (0.25 / 0.5 / 0.75)
  return rng.int(40, 20000) + rng.pick([0.25, 0.5, 0.75]);
}

function pickRevisedVolume(rng, regime, prev) {
  const goUp = rng.chance(0.5);
  let candidate;
  if (regime === 0) {
    const step = prev % 500 === 0 && rng.chance(0.6) ? 500 : 100;
    const delta = rng.int(1, 20) * step;
    candidate = goUp ? prev + delta : Math.max(step, prev - delta);
    if (candidate === prev) candidate = prev + step;
    return candidate;
  }
  if (regime === 3) {
    const frac = rng.pick([0.25, 0.5, 0.75]);
    const shift = rng.int(1, Math.max(5, Math.floor(prev * 0.4)));
    candidate = goUp ? Math.floor(prev) + shift + frac : Math.max(1, Math.floor(prev) - shift) + frac;
    if (candidate === prev) candidate = prev + 0.5;
    return candidate;
  }
  const spread = Math.max(10, Math.floor(prev * 0.45));
  const delta = rng.int(1, spread);
  candidate = goUp ? prev + delta : Math.max(1, prev - delta);
  if (candidate === prev) candidate = prev + rng.int(1, 50);
  return candidate;
}

function pickOutputMetres(rng) {
  if (rng.chance(0.5)) return rng.int(2, 60) * 25;
  return rng.int(15, 2400);
}

function pickDriftedValue(rng, baseValue) {
  const delta = Math.max(1, Math.floor(baseValue * (0.04 + rng.float() * 0.28)));
  const candidate = rng.chance(0.5) ? baseValue + delta : Math.max(1, baseValue - delta);
  return candidate === baseValue ? baseValue + 1 : candidate;
}

function generateNeutralIds(rng, count) {
  const style = rng.int(0, 3);
  const ids = new Array(count);
  const used = new Set();

  if (style === 0) {
    const prefix = rng.pick(ID_PREFIXES);
    const width = count >= 100 ? 3 : 2;
    const start = rng.int(1, 40);
    const nums = new Array(count);
    for (let i = 0; i < count; i++) nums[i] = start + i;
    rng.shuffle(nums);
    for (let i = 0; i < count; i++) {
      ids[i] = `${prefix}-${String(nums[i]).padStart(width, '0')}`;
    }
    return ids;
  }

  if (style === 1) {
    const prefix = rng.pick(ID_PREFIXES);
    for (let i = 0; i < count; i++) {
      let id;
      do {
        id = `${prefix}_${(rng.u32() & 0xffff).toString(16).padStart(4, '0')}`;
      } while (used.has(id));
      used.add(id);
      ids[i] = id;
    }
    return ids;
  }

  if (style === 2) {
    const start = rng.int(1, 90);
    const nums = new Array(count);
    for (let i = 0; i < count; i++) nums[i] = start + i;
    rng.shuffle(nums);
    for (let i = 0; i < count; i++) {
      const prefix = rng.pick(ID_PREFIXES);
      ids[i] = `${prefix}-${nums[i]}`;
    }
    return ids;
  }

  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  for (let i = 0; i < count; i++) {
    let id;
    do {
      let tok = '';
      let bits = rng.u32();
      for (let k = 0; k < 6; k++) {
        tok += alphabet[bits % alphabet.length];
        bits = Math.floor(bits / alphabet.length) || rng.u32();
      }
      id = tok;
    } while (used.has(id));
    used.add(id);
    ids[i] = id;
  }
  return ids;
}

module.exports = function generate(seed) {
  const rng = createRng(seed);

  // Pick timeline scale
  const scaleRoll = rng.float();
  let tOrigin;
  let pastSpan;
  let futureSpan;
  if (scaleRoll < 0.40) {
    // PS03-like minutes-of-day
    tOrigin = rng.int(420, 900);
    pastSpan = rng.int(16, 90);
    futureSpan = rng.int(12, 80);
  } else if (scaleRoll < 0.75) {
    // Compact integer ticks
    tOrigin = rng.int(0, 40);
    pastSpan = rng.int(16, 80);
    futureSpan = rng.int(10, 70);
  } else {
    // Large integer ticks
    tOrigin = rng.int(1000, 40000);
    pastSpan = rng.int(20, 400);
    futureSpan = rng.int(15, 300);
  }
  const asOf = tOrigin + pastSpan;

  // Pick seed-level density profile for meaningful event-count variability
  const densityRoll = rng.float();
  const profile = densityRoll < 0.15
    ? { aliasRate: 0.35, maxAlias: 2, lateStaleRate: 0.55, maxLateStale: 2, unitMRate: 0.18, incompatRate: 0.20, burstRate: 0.04 }
    : densityRoll < 0.70
      ? { aliasRate: 0.65, maxAlias: 4, lateStaleRate: 0.75, maxLateStale: 3, unitMRate: 0.35, incompatRate: 0.38, burstRate: 0.14 }
      : { aliasRate: 0.85, maxAlias: 6, lateStaleRate: 0.88, maxLateStale: 4, unitMRate: 0.52, incompatRate: 0.55, burstRate: 0.28 };

  const volRoll = rng.float();
  const volumeRegime = volRoll < 0.35 ? 0 : volRoll < 0.80 ? 1 : volRoll < 0.95 ? 2 : 3;
  const scopeMask = pickScopeMask(rng);

  // Small empty-stream edge case (~0.2% of seeds overall)
  if (scopeMask === 0 && rng.chance(0.06)) {
    return {
      events: [],
      asOf,
      expected: { east1: null, east2: null, west1: null, west2: null },
    };
  }

  const rawEvents = [];
  const expected = { east1: null, east2: null, west1: null, west2: null };

  function pushRaw(ev) {
    const idx = rawEvents.length;
    rawEvents.push(ev);
    return idx;
  }

  // Helper to emit a unit:'m' distractor sub-graph for any slot
  function emitUnitMDistractor(slot, afterTime) {
    const baseMax = asOf - 1;
    const preferLate = afterTime !== null && afterTime < asOf && rng.chance(0.5);
    const minT = preferLate ? Math.min(afterTime + 1, baseMax) : tOrigin;
    const mAvail = rng.int(minT, Math.max(minT, baseMax));
    const mVal = pickOutputMetres(rng);
    const mIdx = pushRaw({
      available: mAvail,
      kind: 'meter',
      site: slot.site,
      period: slot.period,
      unit: 'm',
      days: 30,
      value: mVal,
      supersedesIdx: null,
      parentIdx: null,
    });

    // Either a university-style confirmation letter (parent -> meter) OR a unit:'m' correction letter
    const letterRoll = rng.float();
    if (letterRoll < 0.40) {
      pushRaw({
        available: rng.int(mAvail, asOf),
        kind: 'letter',
        site: slot.site,
        period: slot.period,
        unit: 'm',
        days: 30,
        value: mVal,
        supersedesIdx: null,
        parentIdx: mIdx,
      });
    } else if (letterRoll < 0.58 && mAvail < asOf) {
      const cVal = pickDriftedValue(rng, mVal);
      pushRaw({
        available: rng.int(mAvail + 1, asOf),
        kind: 'letter',
        site: slot.site,
        period: slot.period,
        unit: 'm',
        days: 30,
        value: cVal,
        supersedesIdx: mIdx,
        parentIdx: null,
      });
    }

    // Optional report copies of the unit:'m' meter
    if (rng.chance(0.42)) {
      const copyCount = rng.int(1, 2);
      let prevIdx = mIdx;
      let prevT = mAvail;
      for (let c = 0; c < copyCount; c++) {
        const useChain = c > 0 && rng.chance(0.5);
        const parentIdx = useChain ? prevIdx : mIdx;
        const t = rng.int(useChain ? prevT : mAvail, asOf);
        prevIdx = pushRaw({
          available: t,
          kind: 'report',
          site: slot.site,
          period: slot.period,
          unit: 'm',
          days: 30,
          value: mVal,
          supersedesIdx: null,
          parentIdx,
        });
        prevT = t;
      }
    }
  }

  // Helper to emit an incompatible-period (days !== 30) distractor sub-graph for any slot
  function emitIncompatiblePeriodDistractor(slot, afterTime) {
    const count = rng.chance(0.22) ? 2 : 1;
    let firstDays = null;
    for (let k = 0; k < count; k++) {
      let days = rng.pick(INCOMPATIBLE_DAYS);
      if (days === firstDays) {
        days = days === 14 ? 60 : 14;
      }
      firstDays = days;

      const preferLate = afterTime !== null && afterTime < asOf && rng.chance(0.55);
      const minT = preferLate ? Math.min(afterTime + 1, asOf) : tOrigin;
      const mAvail = rng.int(minT, asOf);
      const mVal = pickVolume(rng, volumeRegime);
      const mIdx = pushRaw({
        available: mAvail,
        kind: 'meter',
        site: slot.site,
        period: slot.period,
        unit: 'L',
        days,
        value: mVal,
        supersedesIdx: null,
        parentIdx: null,
      });

      // Optional correction letter on the incompatible-period meter (same incompatible days)
      if (mAvail < asOf && rng.chance(0.25)) {
        const cAvail = rng.int(mAvail + 1, asOf);
        pushRaw({
          available: cAvail,
          kind: 'letter',
          site: slot.site,
          period: slot.period,
          unit: 'L',
          days,
          value: pickRevisedVolume(rng, volumeRegime, mVal),
          supersedesIdx: mIdx,
          parentIdx: null,
        });
      }

      // Optional report copy of the incompatible-period meter
      if (rng.chance(0.35)) {
        pushRaw({
          available: rng.int(mAvail, asOf),
          kind: 'report',
          site: slot.site,
          period: slot.period,
          unit: 'L',
          days,
          value: mVal,
          supersedesIdx: null,
          parentIdx: mIdx,
        });
      }
    }
  }

  // On ~10% of full-scope seeds, calibrate west2 final expected value for zero net combined change
  const wantFlatTotal = scopeMask === 0b1111 && rng.chance(0.10);

  for (let s = 0; s < SLOTS.length; s++) {
    const slot = SLOTS[s];
    const isPresent = (scopeMask & slot.bit) !== 0;

    if (isPresent) {
      // Determine active correction chain depth (0 = base meter only, 1..3 = explicit corrections)
      const depthRoll = rng.float();
      const activeDepth = depthRoll < 0.42 ? 0 : depthRoll < 0.81 ? 1 : depthRoll < 0.95 ? 2 : 3;

      // Determine future correction depth (arriving strictly after asOf)
      const futRoll = rng.float();
      const futureDepth = futRoll < 0.58 ? 0 : futRoll < 0.91 ? 1 : 2;

      const wantLateStale = activeDepth >= 1 && rng.chance(profile.lateStaleRate);
      const pinActiveAtAsOf = !wantLateStale && rng.chance(0.22);
      const activeMaxT = wantLateStale ? asOf - 1 : asOf;

      const activeTimes = pickStrictlyIncreasing(
        rng,
        activeDepth + 1,
        tOrigin,
        activeMaxT,
        false,
        pinActiveAtAsOf,
      );

      // Build values along the active chain
      const activeValues = new Array(activeDepth + 1);
      activeValues[0] = pickVolume(rng, volumeRegime);
      for (let i = 1; i <= activeDepth; i++) {
        if (i === 2 && activeDepth === 2 && rng.chance(0.10)) {
          // Revision back to original baseline (retraction of an erroneous first correction)
          activeValues[i] = activeValues[0];
        } else {
          activeValues[i] = pickRevisedVolume(rng, volumeRegime, activeValues[i - 1]);
        }
      }

      if (wantFlatTotal && slot.key === 'west2') {
        const target = expected.east1 + expected.west1 - expected.east2;
        if (Number.isFinite(target) && target > 0) {
          activeValues[activeDepth] = target;
          for (let i = activeDepth - 1; i >= 0; i--) {
            while (
              activeValues[i] === activeValues[i + 1] ||
              (i > 0 && activeValues[i] === activeValues[i - 1])
            ) {
              activeValues[i] = pickRevisedVolume(rng, volumeRegime, activeValues[i + 1]);
            }
          }
        }
      }

      // Emit active chain: index 0 is base meter, indices 1..activeDepth are explicit correction letters
      const activeNodeIndices = new Array(activeDepth + 1);
      for (let i = 0; i <= activeDepth; i++) {
        activeNodeIndices[i] = pushRaw({
          available: activeTimes[i],
          kind: i === 0 ? 'meter' : 'letter',
          site: slot.site,
          period: slot.period,
          unit: 'L',
          days: 30,
          value: activeValues[i],
          supersedesIdx: i === 0 ? null : activeNodeIndices[i - 1],
          parentIdx: null,
        });
      }

      // Record forward-constructed ground truth
      const headIdx = activeNodeIndices[activeDepth];
      const headTime = activeTimes[activeDepth];
      const headValue = activeValues[activeDepth];
      expected[slot.key] = headValue;

      // Emit future corrections (available > asOf) superseding the active head
      const futureNodeIndices = [];
      const futureTimes = pickStrictlyIncreasing(
        rng,
        futureDepth,
        asOf + 1,
        asOf + futureSpan,
        rng.chance(0.30),
        false,
      );
      let prevIdx = headIdx;
      let prevVal = headValue;
      for (let j = 0; j < futureDepth; j++) {
        const fVal = pickRevisedVolume(rng, volumeRegime, prevVal);
        const fIdx = pushRaw({
          available: futureTimes[j],
          kind: 'letter',
          site: slot.site,
          period: slot.period,
          unit: 'L',
          days: 30,
          value: fVal,
          supersedesIdx: prevIdx,
          parentIdx: null,
        });
        futureNodeIndices.push(fIdx);
        prevIdx = fIdx;
        prevVal = fVal;
      }

      // Track copy trees per active node so multi-hop alias chains can reference earlier copies
      const copiesByNode = activeNodeIndices.map((idx, i) => [{ idx, available: activeTimes[i] }]);

      // Emit regular alias copies (kind: 'report') for base meter / intermediate nodes
      if (rng.chance(profile.aliasRate)) {
        const isBurst = rng.chance(profile.burstRate);
        const copyCount = isBurst ? rng.int(4, 6) : rng.int(1, profile.maxAlias);
        const targetNodePos = activeDepth === 0 ? 0 : (rng.chance(0.75) ? 0 : rng.int(0, activeDepth - 1));
        const targetVal = activeValues[targetNodePos];
        const pool = copiesByNode[targetNodePos];
        const maxCopyTime = targetNodePos < activeDepth && !wantLateStale
          ? Math.min(asOf, activeTimes[targetNodePos + 1])
          : asOf;

        for (let c = 0; c < copyCount; c++) {
          // Pick direct source or earlier report copy (forming fan-out AND multi-hop alias chains)
          const parentEntry = pool.length === 1 || rng.chance(0.45)
            ? pool[0]
            : pool[rng.int(1, pool.length - 1)];
          const minT = parentEntry.available;
          const capT = Math.max(minT, maxCopyTime);
          const avail = rng.int(minT, capT);
          const val = rng.chance(0.85) ? targetVal : pickDriftedValue(rng, targetVal);
          const repIdx = pushRaw({
            available: avail,
            kind: 'report',
            site: slot.site,
            period: slot.period,
            unit: 'L',
            days: 30,
            value: val,
            supersedesIdx: null,
            parentIdx: parentEntry.idx,
          });
          pool.push({ idx: repIdx, available: avail });
        }
      }

      // Emit late stale copies (kind: 'report') arriving strictly AFTER the active correction head
      if (wantLateStale && headTime < asOf) {
        // Choose a superseded node whose value strictly differs from the winning headValue
        const staleCandidates = [];
        for (let i = 0; i < activeDepth; i++) {
          if (activeValues[i] !== headValue) staleCandidates.push(i);
        }
        const stalePos = rng.pick(staleCandidates);
        const staleVal = activeValues[stalePos];
        const stalePool = copiesByNode[stalePos];
        const lateCount = rng.int(1, profile.maxLateStale);

        for (let c = 0; c < lateCount; c++) {
          // Eligible parents must have available <= asOf; prefer earlier copies to build deep chains
          const parentEntry = stalePool.length === 1 || rng.chance(0.4)
            ? stalePool[0]
            : stalePool[rng.int(1, stalePool.length - 1)];
          const minLateT = Math.max(headTime + 1, parentEntry.available);
          if (minLateT > asOf) continue;
          const avail = c === 0 && rng.chance(0.25) ? asOf : rng.int(minLateT, asOf);
          const repIdx = pushRaw({
            available: avail,
            kind: 'report',
            site: slot.site,
            period: slot.period,
            unit: 'L',
            days: 30,
            value: staleVal,
            supersedesIdx: null,
            parentIdx: parentEntry.idx,
          });
          stalePool.push({ idx: repIdx, available: avail });
        }
      }

      // Optional fresh report copies (direct or chained) citing the active correction head itself
      if (activeDepth >= 1 && rng.chance(0.32)) {
        const freshCount = rng.chance(0.35) ? 2 : 1;
        let freshParent = headIdx;
        let freshMinT = headTime;
        for (let f = 0; f < freshCount; f++) {
          const avail = rng.int(freshMinT, asOf);
          const fRepIdx = pushRaw({
            available: avail,
            kind: 'report',
            site: slot.site,
            period: slot.period,
            unit: 'L',
            days: 30,
            value: headValue,
            supersedesIdx: null,
            parentIdx: freshParent,
          });
          if (rng.chance(0.6)) {
            freshParent = fRepIdx;
            freshMinT = avail;
          }
        }
      }

      // Optional future report copy citing a future correction or active head
      if (futureNodeIndices.length > 0 && rng.chance(0.30)) {
        const fPick = rng.int(0, futureNodeIndices.length - 1);
        const fIdx = futureNodeIndices[fPick];
        const fEv = rawEvents[fIdx];
        pushRaw({
          available: rng.int(fEv.available, asOf + futureSpan + 10),
          kind: 'report',
          site: slot.site,
          period: slot.period,
          unit: 'L',
          days: 30,
          value: fEv.value,
          supersedesIdx: null,
          parentIdx: fIdx,
        });
      }

      // Optional distractors on present slots: unit:'m' and incompatible-period meters
      if (rng.chance(profile.unitMRate)) {
        emitUnitMDistractor(slot, headTime);
      }
      if (rng.chance(profile.incompatRate)) {
        emitIncompatiblePeriodDistractor(slot, headTime);
      }
    } else {
      // Missing slot: expected[slot.key] stays null
      expected[slot.key] = null;

      // Combine independent missingness traps (future-only, report-only, unit:'m'-only, incompatible-days-only)
      const emitFuture = rng.chance(0.42);
      const emitReportOnly = rng.chance(0.42);
      const emitUnitM = rng.chance(0.36);
      const emitIncompat = rng.chance(0.38);

      if (emitFuture) {
        const futCorrDepth = rng.chance(0.40) ? (rng.chance(0.80) ? 1 : 2) : 0;
        const futTimes = pickStrictlyIncreasing(
          rng,
          futCorrDepth + 1,
          asOf + 1,
          asOf + futureSpan,
          rng.chance(0.32),
          false,
        );
        let prevIdx = null;
        let prevVal = pickVolume(rng, volumeRegime);
        for (let i = 0; i <= futCorrDepth; i++) {
          const val = i === 0 ? prevVal : pickRevisedVolume(rng, volumeRegime, prevVal);
          const idx = pushRaw({
            available: futTimes[i],
            kind: i === 0 ? 'meter' : 'letter',
            site: slot.site,
            period: slot.period,
            unit: 'L',
            days: 30,
            value: val,
            supersedesIdx: prevIdx,
            parentIdx: null,
          });
          prevIdx = idx;
          prevVal = val;
        }
        if (rng.chance(0.35)) {
          const fEv = rawEvents[prevIdx];
          pushRaw({
            available: rng.int(fEv.available, asOf + futureSpan + 10),
            kind: 'report',
            site: slot.site,
            period: slot.period,
            unit: 'L',
            days: 30,
            value: fEv.value,
            supersedesIdx: null,
            parentIdx: prevIdx,
          });
        }
      }

      if (emitReportOnly) {
        // Secondary reports (kind:'report') with available <= asOf and NO meter — must NOT count as meter
        const repCount = rng.int(1, Math.min(5, profile.maxAlias + 1));
        const sharedVal = pickVolume(rng, volumeRegime);
        const repPool = [];
        for (let r = 0; r < repCount; r++) {
          const hasParent = repPool.length > 0 && rng.chance(0.75);
          const parentEntry = hasParent ? repPool[rng.int(0, repPool.length - 1)] : null;
          const minT = parentEntry ? parentEntry.available : tOrigin;
          const avail = r === 0 && rng.chance(0.20) ? asOf : rng.int(minT, asOf);
          const idx = pushRaw({
            available: avail,
            kind: 'report',
            site: slot.site,
            period: slot.period,
            unit: 'L',
            days: 30,
            value: rng.chance(0.85) ? sharedVal : pickDriftedValue(rng, sharedVal),
            supersedesIdx: null,
            parentIdx: parentEntry ? parentEntry.idx : null,
          });
          repPool.push({ idx, available: avail });
        }
      }

      if (emitUnitM) {
        emitUnitMDistractor(slot, null);
      }

      if (emitIncompat) {
        emitIncompatiblePeriodDistractor(slot, null);
      }
    }
  }

  // Assign opaque neutral IDs independently of creation order and timestamp order
  const ids = generateNeutralIds(rng, rawEvents.length);
  const events = new Array(rawEvents.length);
  for (let i = 0; i < rawEvents.length; i++) {
    const r = rawEvents[i];
    events[i] = {
      id: ids[i],
      available: r.available,
      kind: r.kind,
      site: r.site,
      period: r.period,
      unit: r.unit,
      days: r.days,
      value: r.value,
      supersedes: r.supersedesIdx === null ? null : ids[r.supersedesIdx],
      parent: r.parentIdx === null ? null : ids[r.parentIdx],
    };
  }

  // Vary stream ordering: 80% shuffled, 10% ascending available, 10% descending available
  const orderRoll = rng.float();
  if (orderRoll < 0.80) {
    rng.shuffle(events);
  } else if (orderRoll < 0.90) {
    events.sort((a, b) => (a.available - b.available) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  } else {
    events.sort((a, b) => (b.available - a.available) || (b.id < a.id ? -1 : b.id > a.id ? 1 : 0));
  }

  return { events, asOf, expected };
};
