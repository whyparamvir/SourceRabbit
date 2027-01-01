// SourceRabbit PS03 check engine. Pure functions, no dependencies, no I/O.
// globalThis.RabbitEngine = { parse(text), evaluate(parsed, data) }
(() => {
  'use strict';

  // ---------- Exact rational arithmetic (BigInt), so 0.1 + 0.2 equals 0.3 ----------
  const ratio = (n, d = 1n) => (d < 0n ? { n: -n, d: -d } : { n, d });
  const exact = (x) => {
    const [mantissa, exponent = '0'] = String(x).split('e');
    const [whole, fraction = ''] = mantissa.split('.');
    const shift = Number(exponent) - fraction.length;
    const n = BigInt(whole + fraction);
    return shift < 0 ? ratio(n, 10n ** BigInt(-shift)) : ratio(n * 10n ** BigInt(shift));
  };
  const add = (a, b) => ratio(a.n * b.d + b.n * a.d, a.d * b.d);
  const neg = (a) => ratio(-a.n, a.d);
  const sub = (a, b) => add(a, neg(b));
  const mul = (a, b) => ratio(a.n * b.n, a.d * b.d);
  const div = (a, b) => ratio(a.n * b.d, a.d * b.n);
  const sign = (a) => (a.n > 0n) - (a.n < 0n);
  const cmp = (a, b) => sign(sub(a, b));
  const ONE = ratio(1n);
  const HUNDRED = ratio(100n);

  // Magnitude as text. Terminating values print in full, others are rounded and prefixed.
  // `avoid` adds digits until a rounded value no longer looks equal to the claimed one.
  const show = (a, prefix = 'about ', avoid = '') => {
    const size = a.n < 0n ? -a.n : a.n;
    const at = (dp) => {
      const scale = 10n ** BigInt(dp);
      const digits = String((size * scale * 2n + a.d) / (2n * a.d)).padStart(dp + 1, '0');
      const whole = digits.slice(0, digits.length - dp).replace(/\B(?=(\d{3})+$)/g, ',');
      const text = whole + (dp ? '.' + digits.slice(-dp) : '').replace(/\.?0+$/, '');
      return { text, full: (size * scale) % a.d === 0n };
    };
    for (let dp = 0; dp <= 12; dp++) if (at(dp).full) return at(dp).text;
    let dp = 2;
    while (dp < 12 && ['0', avoid].includes(at(dp).text)) dp++;
    return prefix + at(dp).text;
  };
  const isFull = (a) => !show(a, '~').startsWith('~');
  const signed = (a) => (sign(a) < 0 ? '−' : sign(a) > 0 ? '+' : '') + show(a, '');
  const equals = (a) => `${isFull(a) ? '=' : '≈'} ${signed(a)}`;
  const list = (items) => (items.length < 3 ? items.join(' and ') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

  // ---------- Parsing. Anything the records cannot settle is rejected with an `issue` ----------
  const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
  const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
  const FRACTIONS = { half: 50, 'a half': 50, 'a quarter': 25, 'one quarter': 25, 'three quarters': 75, 'a fifth': 20, 'one fifth': 20, 'two fifths': 40, 'three fifths': 60, 'a tenth': 10, 'one tenth': 10 };
  const DOWN = 'cut|cuts|cutting|reduc(?:e|es|ed|ing|tion)|fell|falls?|fallen|falling|down|decreas(?:e|es|ed|ing)|drop(?:s|ped|ping)?|lower(?:s|ed|ing)?|less|declin(?:e|es|ed|ing)|slash(?:es|ed|ing)?|sav(?:e|es|ed|ing)|shr(?:ank|ink|inks|unk)|trim(?:s|med|ming)?|plung(?:e|es|ed|ing)|slip(?:s|ped|ping)?|tumbl(?:e|es|ed|ing)|slump(?:s|ed|ing)?|fewer|dip(?:s|ped)?|ease(?:s|d)';
  const UP = 'rose|rises?|risen|rising|increas(?:e|es|ed|ing)|up|grew|grow(?:s|n|ing)?|higher|more|climb(?:s|ed|ing)?|jump(?:s|ed|ing)?|surg(?:e|es|ed|ing)|rais(?:e|es|ed|ing)|gain(?:s|ed)?|soar(?:s|ed|ing)?|leap(?:s|t|ed)?|swell(?:s|ed)?';
  const word = (alternatives, flags) => new RegExp(`\\b(?:${alternatives})\\b`, flags);
  const COMPARATORS = [
    // Negated forms first, so "no more than" is not read as "more than".
    ['lte', false, '(?:no|not) (?:more|higher|greater) than|at most|up to|as much as|a maximum of'],
    ['gte', false, '(?:no|not) (?:less|lower|fewer) than|at least|a minimum of'],
    ['gte', true, 'more than|over|above|exceed(?:s|ed|ing)?|(?:by )?in excess of|upwards of'],
    ['lte', true, 'less than|under|below'],
    ['eq', false, 'exactly|precisely|only'],
  ];
  // Every word must be accounted for. An unknown word may change the meaning, so it is refused, not skipped.
  const KNOWN_WORDS = new Set((`@ a an the its their in at of by with for from and has have had is are was were been being did do it that there now
    riverloom riverloom's company company's firm firm's group group's textile maker mill mill's mills mills' factory factory's factories factories' site site's sites plant plants
    east east's eastern west west's western both all each every individually two 2 across combined together overall companywide groupwide wide in total altogether
    water use uses used using usage consumption consumed consumes consume total litres liters litre liter volume amount amounts quantity
    cloth fabric output production produced produces produce made makes make wove weaves woven metres meters metre
    change changed cut cuts reduction rate report reports reported reporting recorded records saw sees posted shows achieved period periods between during to became become becomes went gone held holds taken needs needed squeezed FLAT`).split(/\s+/));
  const PLURAL_SITES = '(?:mills|factories|sites|plants)';
  const DETERMINERS = "(?:(?:of|its|the|their|two|2|riverloom(?:'s)?) )*";

  function parse(text) {
    const out = { scope: 'company', metric: 'total', op: 'direction', direction: 'flat', percent: null, valid: false };
    const fail = (issue) => ({ ...out, valid: false, issue });
    if (typeof text !== 'string' || !text.trim()) return fail('Enter one sentence to check.');
    if (text.length > 300) return fail('Check one short sentence at a time.');

    let s = ` ${text.toLowerCase()} `
      .replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u2010-\u2015\u2212]/g, '-')
      .replace(/\b(?:per ?cent|pct)\b/g, '%').replace(/(\d) ?pc\b/g, '$1%')
      .replace(/\b(?:l|lit(?:re|er)s?) ?\/ ?(?:m|met(?:re|er)s?)\b/g, 'litres per metre');
    if (/[\s(]-\s?\d/.test(s)) return fail('Write the change in words, such as "fell by 5%", not as a negative number.');
    if (/%[ -]?points?\b/.test(s)) return fail('Percentage points do not apply to water use. Give a percentage change.');
    const raw = s.replace(/-/g, ' ');
    s = s.replace(/-/g, ' ').replace(/\b(?:p[12]|period [12]|30 days?)\b/g, ' ').replace(/\s+/g, ' ');

    if (/\bp(?:eriod )?2\b.*\bp(?:eriod )?1\b/.test(raw)) return fail('State the change from period 1 to period 2.');
    s = s.replace(/\bhalf (?:a|of one|of a) ?%/g, '0.5%').replace(/\bquadrupl(?:es|ed|ing)\b/g, '300% increase')
      .replace(/\b(?:higher|lower|more|less|fewer) than in the (?:first|previous|earlier) (?:30 day )?period\b/g, (m) => m.split(' ')[0])
      .replace(/^ compared with the (?:previous|first|earlier) (?:30 day )?period,?/, ' ');

    // Percentage: digits, words, fractions or "halved". The value becomes the token "@".
    const percents = [];
    const token = (value) => { percents.push(value); return '@'; };
    s = s.replace(/(\d[\d,]*(?:\.\d+)?|\.\d+) ?%/g, (_, n) => token(Number(n.replace(/,/g, ''))))
      .replace(new RegExp(`\\b(?:(${TENS.join('|')})(?: (${ONES.slice(1, 10).join('|')}))?|(${ONES.join('|')})|(?:one|a) hundred) ?%`, 'g'),
        (_, tens, unit, small) => token(tens ? 20 + 10 * TENS.indexOf(tens) + (unit ? ONES.indexOf(unit) : 0) : small ? ONES.indexOf(small) : 100))
      .replace(new RegExp(`\\bby ((?:${COMPARATORS.map((c) => c[2]).join('|')}) )?(${Object.keys(FRACTIONS).join('|')})\\b`, 'g'),
        (_, comparator = '', f) => `by ${comparator}${token(FRACTIONS[f])}`)
      .replace(/\bhalv(?:es|ed|ing)\b/g, () => `${token(50)} cut`)
      .replace(/\bdoubl(?:es|ed|ing)\b/g, () => `${token(100)} increase`)
      .replace(/\btripl(?:es|ed|ing)\b/g, () => `${token(200)} increase`);
    if (percents.length > 1) return fail('This makes more than one numerical claim. Check them one at a time.');
    if (percents.length) { out.percent = percents[0]; out.op = 'eq'; }
    if (/(?:~|≈|\b(?:about|around|roughly|nearly|almost|approximately|approx\.?|close to|some|circa|just (?:over|under|above|below))) ?@|@ ?(?:or so|ish)\b/.test(s)) {
      return fail('Approximate wording has no fixed threshold. Say exactly, at least or at most.');
    }
    let strict = false;
    for (const [op, isStrict, words] of COMPARATORS) {
      const pattern = new RegExp(`\\b(?:${words}) (?:a )?@`);
      if (pattern.test(s)) { s = s.replace(pattern, '@'); out.op = op; strict = isStrict; break; }
    }
    s = s.replace(/@ at (?:the very |the )?(least|most)\b/, (_, way) => { out.op = way === 'least' ? 'gte' : 'lte'; return '@'; });
    s = s.replace(/@ or (more|less)\b/, (_, way) => { out.op = way === 'more' ? 'gte' : 'lte'; return '@'; });
    if (/\bto @/.test(s)) return fail('This gives a level to reach. State the percentage change instead.');

    // Denominator, removed before scope so "every metre" is not read as "every factory".
    let perMetre = false;
    s = s.replace(/\b(?:per|for (?:each|every)|each|every) (?:met(?:re|er)|unit)\b(?: of (?:cloth|fabric|output|production))?|\bwater intens(?:ity|ive)\b/g,
      (match) => { perMetre = true; return match.startsWith('water') ? 'water' : ' '; });
    if (perMetre && /\b(?:and|plus) (?:overall|in total|total)\b|\b(?:overall|in total|total) (?:and|plus)\b/.test(s)) return fail('This covers two measures. Check total water use and water per metre separately.');
    if (/\bper\b|\//.test(s)) return fail('The records only support water use per metre of cloth, not this denominator.');
    if (/\d/.test(s.replace(new RegExp(`\\b2 (?=${PLURAL_SITES})`, 'g'), '')) || word('third|thirds|half|quarters?|fifths?|tenths?|twice|times|\\w+fold').test(s)) {
      return fail('Only one percentage change can be checked. Remove other figures, dates and fractions.');
    }

    // Direction, after neutralising "did not change".
    s = s.replace(/\b(?:(?:did|has|have|does)(?: not|n't) chang(?:e|ed)|no change|unchanged|flat|steady|stable|constant|(?:stayed|remained|was|is) the same)\b/g, 'FLAT');
    if (/\b(?:not|never|no|without|fail(?:s|ed)?|den(?:y|ies|ied)|revers\w+|offset\w*|false|myth)\b|n't\b/.test(s)) return fail('Negated wording is not supported. State the change directly.');
    if (word('could|will|would|may|might|should|can|if|plan(?:s|ned)?|aim(?:s|ed)?|hopes?|targets?|goal|expect(?:s|ed)?|pledg\\w+|promis\\w+|forecast|projected').test(s) || new RegExp(`\\bto (?:${DOWN}|${UP})\\b`).test(s)) {
      return fail('This is a plan or possibility. Only recorded changes can be checked.');
    }
    if (word('years?|annual(?:ly)?|weeks?|weekly|daily|decades?|quarterly|january|february|march|april|june|july|august|september|october|november|december').test(s)) {
      return fail('Only the change between the two 30-day periods can be checked. Remove other dates and time spans.');
    }
    s = s.replace(/\bthan (?:before|previously|earlier)\b/g, ' ');
    if (/\b(?:than|compared|versus|vs)\b/.test(s)) return fail('The records track change over time, not comparisons. State only the change.');
    if (word('thanks to|because|due to|after|following|led by|driven by|based on|despite|while|but').test(s)) return fail('This links the change to something else. State only the change, as its cause is not in the records.');
    const verbs = [['down', DOWN], ['up', UP], ['flat', 'FLAT']].filter(([, words]) => word(words).test(s));
    if (verbs.length > 1) return fail('This describes more than one change. Check them one at a time.');
    if (!verbs.length) return fail('Say whether the amount fell, rose or stayed the same.');
    out.direction = verbs[0][0];
    if (out.direction === 'flat' && out.percent !== null) return fail('This gives both a percentage and no change.');

    const neutral = new RegExp(`\\b(?:${DOWN}|${UP})\\b`, 'g');
    const strange = s.replace(neutral, ' ').replace(/[.,!?;:"()]/g, ' ').split(/\s+/).filter((w) => w && !KNOWN_WORDS.has(w));
    const specific = strange.length ? `The word "${strange[0]}" may change the meaning, so this headline needs a closer reading. Use only the place, the measure and the change.` : '';

    // Metric
    if (word('emissions?|carbon|energy|electricity|power|fuel|gas|dyes?|chemicals?|costs?|bills?|prices?|spending|profits?|sales|waste|wastewater|pollution|discharge|quality|savings|efficien\\w+|average|hot|drinking|fresh|freshwater|groundwater|river|recycled|rain').test(s)) {
      return fail('The records only cover overall water use and cloth output.');
    }
    const water = /\bwater\b|\blitres\b|\bliters\b/.test(s);
    const cloth = /\b(?:cloth|fabric|output|production)\b/.test(s);
    if (water && cloth) return fail('Say either total water use or water use per metre of cloth.');
    if (!water && (!cloth || perMetre)) return fail('Say whether this is about water use, water use per metre or cloth output.');
    out.metric = perMetre ? 'intensity' : water ? 'total' : 'output';

    // Scope
    const combined = word('combined|together|overall|company ?wide|group ?wide|in total|altogether').test(s);
    const company = word('riverloom|company|firm|group').test(s);
    const east = word('east(?:ern)?').test(s);
    const west = word('west(?:ern)?').test(s);
    const every = /\b(?:each|every|individually)\b/.test(s);
    const both = new RegExp(`\\b(?:both|all) ${DETERMINERS}(?:${PLURAL_SITES}|east)\\b`).test(s);
    const pooled = new RegExp(`\\bacross (?:both |all )?${DETERMINERS}${PLURAL_SITES}\\b`).test(s);
    const unclear = 'It is unclear whose change this is. Name East, West, each factory or Riverloom overall.';
    if (word('some|most|many|several|either|neither|only|one|another|including|excluding|except|customers?|suppliers?|rivals?|competitors?|systems?|technology|machines?|equipment').test(s)) return fail(unclear);
    if (every || (both && !combined && !pooled)) {
      if (combined || pooled || east !== west) return fail(unclear);
      out.scope = 'each';
    } else if (east && west) {
      if (!combined) return fail('Say whether this means East and West each, or combined.');
    } else if (east || west) {
      const site = `(?:${DETERMINERS}(?:east|west)(?:ern)?)\\b`;
      const attached = s.search(word('east(?:ern)?|west(?:ern)?')) < s.search(word(`${DOWN}|${UP}|FLAT`))
        || new RegExp(`\\b(?:at|in|for|within|inside|${DOWN}|${UP}) ${site}`).test(s);
      if (company && (combined || pooled || !attached)) return fail(unclear);
      out.scope = east ? 'east' : 'west';
    } else if (word('mill|factory|site|plant|pilot|trial').test(s)) {
      return fail(unclear);
    } else if (!company && !new RegExp(`\\b(?:its|the|their|all|both) ${DETERMINERS}${PLURAL_SITES}\\b`).test(s)) {
      return fail(unclear);
    }
    if (specific) return fail(specific);
    return { ...out, valid: true, ...(strict && { strict }) };
  }

  // ---------- Evaluation ----------
  const SITES = { east: 'East', west: 'West' };
  const OWNER = { company: 'Riverloom', ...SITES };
  const METRICS = { total: ['total water use', 'L'], intensity: ['water use per metre', 'L/m'], output: ['cloth output', 'm'] };
  const READINGS = {
    east1: 'East P1 water use', east2: 'East P2 water use', west1: 'West P1 water use', west2: 'West P2 water use',
    cloth1: 'East P1 cloth output', cloth2: 'East P2 cloth output',
    westCloth1: 'West P1 cloth output', westCloth2: 'West P2 cloth output', // never in the records
  };
  const waterKey = (site, period) => site + period;
  const clothKey = (site, period) => (site === 'east' ? 'cloth' : 'westCloth') + period;

  // One measured change: exact values for both periods, or the readings that are missing.
  function measure(scope, metric, values) {
    const sites = scope === 'company' ? ['east', 'west'] : [scope];
    const [noun, unit] = METRICS[metric];
    const label = `${OWNER[scope]}'s ${noun}`;
    const sumText = (keys, u) => keys.map((k) => `${show(values[k])} ${u}`).join(' + ');
    const sum = (keys) => keys.map((k) => values[k]).reduce(add);
    const periods = [1, 2].map((p) => ({ water: sites.map((s) => waterKey(s, p)), cloth: sites.map((s) => clothKey(s, p)) }));
    const needed = [...(metric === 'output' ? [] : ['water']), ...(metric === 'total' ? [] : ['cloth'])];
    const missing = needed.flatMap((kind) => periods.flatMap((p) => p[kind])).filter((k) => !values[k]);
    const fact = { scope, metric, label, unit, missing, formula: `${label}: (P2 − P1) ÷ P1 × 100` };
    if (missing.length) return fact;

    if (metric === 'intensity' && periods.some((p) => sign(sum(p.cloth)) === 0)) return { ...fact, undefined: `${label} is undefined because cloth output is zero.` };
    const steps = periods.map((p, i) => {
      const value = metric === 'intensity' ? div(sum(p.water), sum(p.cloth)) : sum(metric === 'total' ? p.water : p.cloth);
      const working = metric === 'intensity' ? `${sumText(p.water, 'L')} ÷ ${sumText(p.cloth, 'm')} ${isFull(value) ? '=' : '≈'} `
        : sites.length > 1 ? `${sumText(metric === 'total' ? p.water : p.cloth, unit)} = ` : '';
      return { value, text: `P${i + 1}: ${working}${show(value, '')} ${unit}` };
    });
    const [from, to] = steps.map((x) => x.value);
    const change = sign(from) ? mul(div(sub(to, from), from), HUNDRED) : null;
    const formula = `${steps.map((x) => x.text).join('; ')}; change: ${change
      ? `(${show(to, '')} − ${show(from, '')}) ÷ ${show(from, '')} × 100 ${equals(change)}%` : 'percentage undefined from a zero baseline'}`;
    return { ...fact, from, to, change, formula };
  }

  const describe = (f, avoid) => {
    const range = `(${show(f.from)} ${f.unit} to ${show(f.to)} ${f.unit})`;
    const way = cmp(f.to, f.from);
    if (!way) return `${f.label} was unchanged ${range}`;
    return `${f.label} ${way < 0 ? 'fell' : 'rose'}${f.change ? ` ${show(f.change, 'about ', avoid)}%` : ''} ${range}`;
  };

  function judge(claim, f) {
    if (f.missing.length || f.undefined) return 'unknown';
    const way = cmp(f.to, f.from);
    if (claim.op === 'direction') return way === { down: -1, flat: 0, up: 1 }[claim.direction] ? 'supported' : 'contradicted';
    if (!f.change) return 'unknown';
    const size = claim.direction === 'down' ? neg(f.change) : f.change;
    const gap = cmp(size, claim.limit);
    const holds = claim.op === 'eq' ? gap === 0
      : claim.op === 'gte' ? (claim.strict ? gap > 0 : gap >= 0)
        // "cut by up to 5%" still asserts a cut.
        : (claim.strict ? gap < 0 : gap <= 0) && (sign(size) > 0 || sign(claim.limit) === 0);
    return holds ? 'supported' : 'contradicted';
  }

  // For an incomplete company total: what West would have to show for the claim to hold.
  // Each bound reads West P2 (relation) factor × West P1 + offset.
  function westCondition(claim, { east1, east2, west1, west2 }) {
    if (!east1 || !east2 || (west1 && west2)) return null;
    const down = claim.direction === 'down';
    const line = (relation, factor) => ({ relation, factor, offset: sub(mul(factor, east1), east2) });
    const bounds = [];
    if (claim.op === 'direction') bounds.push(line({ down: '<', up: '>', flat: '=' }[claim.direction], ONE));
    else {
      const share = div(claim.limit, HUNDRED);
      const factor = down ? sub(ONE, share) : add(ONE, share);
      const inward = (claim.op === 'gte') === down ? '<' : '>';
      bounds.push(line(claim.op === 'eq' ? '=' : claim.strict ? inward : { '<': '≤', '>': '≥' }[inward], factor));
      if (claim.op === 'lte' && sign(claim.limit)) bounds.push(line(down ? '<' : '>', ONE));
    }
    const left = west2 ? `${show(west2)} L` : 'West P2';
    let impossible = false;
    const text = bounds.map(({ relation, factor, offset }) => {
      if (west1 || !sign(factor)) {
        const bound = west1 ? add(mul(factor, west1), offset) : offset;
        if ('=≤<'.includes(relation) && (sign(bound) < 0 || (relation === '<' && !sign(bound)))) impossible = true;
        return `${left} ${relation} ${sign(bound) < 0 ? '−' : ''}${show(bound)} L`;
      }
      const term = `${cmp(factor, ONE) ? `${sign(factor) < 0 ? '−' : ''}${show(factor)} × ` : ''}West P1`;
      const tail = sign(offset) ? ` ${sign(offset) < 0 ? '−' : '+'} ${show(offset)} L` : '';
      return `${left} ${relation} ${term}${tail}`;
    }).join(' and ');
    return { text, impossible };
  }

  const claimText = (claim) => {
    if (claim.op === 'direction') return { down: 'it fell', up: 'it rose', flat: 'it was unchanged' }[claim.direction];
    const bound = { eq: 'exactly', gte: claim.strict ? 'more than' : 'at least', lte: claim.strict ? 'less than' : 'at most' }[claim.op];
    return `it ${claim.direction === 'down' ? 'fell' : 'rose'} by ${bound} ${show(claim.limit)}%`;
  };

  // Related East facts that keep a narrow or unknown result in context.
  const CONTEXT = {
    'east/intensity': ['total'], 'east/total': ['intensity'],
    'company/total': ['total', 'intensity'], 'company/intensity': ['intensity'], 'company/output': ['output'],
  };

  function evaluate(parsed, data) {
    const unknown = (reason) => ({ status: 'unknown', reason, sentence: 'This claim has not been checked against the records.', formula: '', missing: '' });
    const p = parsed || {};
    if (!p.valid) return unknown(p.issue || 'This claim could not be interpreted.');
    const isPercent = p.op !== 'direction';
    if (!['company', 'east', 'west', 'each'].includes(p.scope) || !Object.hasOwn(METRICS, p.metric)
      || !['eq', 'gte', 'lte', 'direction'].includes(p.op) || !['down', 'up', 'flat'].includes(p.direction)
      || (isPercent && (p.direction === 'flat' || !Number.isFinite(p.percent) || p.percent < 0))) {
      return unknown('This interpretation is incomplete. Check its scope, measure, direction and percentage.');
    }
    const values = {};
    for (const key of ['east1', 'east2', 'cloth1', 'cloth2', 'west1', 'west2']) {
      const value = data?.[key] ?? null;
      if (value === null) continue;
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return unknown(`${READINGS[key]} must be a number that is zero or more.`);
      values[key] = exact(value);
    }

    const claim = { op: p.op, direction: p.direction, strict: p.strict === true, limit: isPercent ? exact(p.percent) : null };
    const avoid = claim.limit ? show(claim.limit) : '';
    const facts = (p.scope === 'each' ? ['east', 'west'] : [p.scope]).map((scope) => measure(scope, p.metric, values));
    const verdicts = facts.map((f) => judge(claim, f));
    let status = verdicts.includes('contradicted') ? 'contradicted' : verdicts.includes('unknown') ? 'unknown' : 'supported';

    const missing = list(facts.flatMap((f) => f.missing).map((k) => READINGS[k]));
    const known = facts.filter((f) => f.from);
    const gaps = facts.filter((f) => !f.from);
    const condition = p.scope === 'company' && p.metric === 'total' ? westCondition(claim, values) : null;
    const gapText = gaps.map((f) => f.undefined || `${f.label} cannot be compared because ${list(f.missing.map((k) => READINGS[k]))} ${f.missing.length > 1 ? 'are' : 'is'} missing.`);

    const gapSentence = gaps.map((f) => {
      const names = [...new Set(f.missing.map((k) => READINGS[k].replace(/ P\d/, '')))];
      return f.undefined || `The change in ${f.label} is not established because ${list(names)} ${names.length > 1 ? 'are' : 'is'} missing.`;
    });

    let reason;
    if (status === 'unknown' && claim.direction === 'down' && ['eq', 'gte'].includes(claim.op) && cmp(claim.limit, HUNDRED) > 0) {
      status = 'contradicted';
      reason = 'An amount cannot fall by more than 100%.';
    } else if (status === 'unknown' && condition?.impossible) {
      status = 'contradicted';
      reason = `The claim would need ${condition.text}, which is impossible for a water reading.`;
    } else if (status === 'unknown') {
      const baseline = known.filter((f) => isPercent && !f.change).map((f) => `${f.label} started at zero, so a percentage change is undefined.`);
      reason = [...gapText, ...baseline, ...(condition ? [`The claim holds only if ${condition.text}.`] : [])].join(' ');
    } else {
      const decisive = facts.filter((_, i) => verdicts[i] === status);
      reason = `${decisive.map((f) => describe(f, avoid)).join('; ')}. The claim says ${claimText(claim)}.`;
    }

    // Defensible sentence: state only what the records establish, and name what they do not.
    const context = p.scope === 'company' && known.length ? [] : CONTEXT[`${p.scope}/${p.metric}`] || [];
    const stated = [...known, ...context.map((metric) => measure('east', metric, values)).filter((f) => f.from)];
    const sentence = [
      ...gapSentence,
      ...(stated.length ? [`Between the two 30-day periods, ${stated.map((f) => describe(f, avoid)).join('; ')}.`] : []),
    ].join(' ');

    return {
      status, reason, sentence, missing,
      formula: [...(condition ? [condition.text] : []), ...facts.filter((f) => f.from || !condition).map((f) => (facts.length > 1 && f.from ? `${f.label}: ` : '') + f.formula)].join(' | '),
      percentChange: facts.length === 1 && facts[0].change ? Number(signed(facts[0].change).replace('−', '-').replace(/,/g, '')) : null,
      ...(condition && { condition: condition.text }),
    };
  }

  globalThis.RabbitEngine = { parse, evaluate };
})();
