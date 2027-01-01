(function (global) {
  'use strict';

  var EDITION_DATA = [
    {
      east1: 5000,
      east2: 6000,
      cloth1: 100,
      cloth2: 200,
      west1: null,
      west2: null
    },
    {
      east1: 5000,
      east2: 6000,
      cloth1: 100,
      cloth2: 200,
      west1: 15000,
      west2: 10000
    },
    {
      east1: 5000,
      east2: 6000,
      cloth1: 100,
      cloth2: 200,
      west1: 15000,
      west2: 13000
    }
  ];

  var BASE_SOURCES_0850 = [
    {
      id: 'east-water',
      title: 'East Mill Water Meter Log (08:50)',
      kind: 'record',
      quote: 'Fictional PS03 facility record (East Mill, 30-day billing windows): Period 1 metered water intake was 5,000 L; Period 2 metered water intake was 6,000 L. Scope: East Mill only; West Mill meters are not included.',
      note: 'Primary East site water volume record (08:50). Supports east1 = 5,000 L and east2 = 6,000 L (up 1,000 L, or +20%, at East alone).',
      parent: null,
      stale: false
    },
    {
      id: 'east-cloth',
      title: 'East Mill Cloth Output Log (08:50)',
      kind: 'record',
      quote: 'Fictional PS03 production record (East Mill, matching 30-day windows): Period 1 finished cloth output was 100 m; Period 2 finished cloth output was 200 m. Scope: East Mill looms only; West Mill output is not recorded here.',
      note: 'Primary East site cloth output record (08:50). Supports cloth1 = 100 m and cloth2 = 200 m; paired with east-water, East intensity fell from 50 L/m to 30 L/m.',
      parent: null,
      stale: false
    },
    {
      id: 'pilot-east',
      title: 'Riverloom East Rinse-Recovery Pilot Brief (08:50)',
      kind: 'pilot',
      quote: 'Fictional PS03 pilot brief: During the 30-day East Mill pilot, water intensity dropped 40%, from 50 L/m (5,000 L across 100 m) in Period 1 to 30 L/m (6,000 L across 200 m) in Period 2. Figures cover East Mill intensity per metre only and do not report West Mill water or cloth output.',
      note: 'Single underlying pilot cited by all five 08:50 stories. East per-metre intensity dropped 40% while East water volume rose 20%; combined Riverloom water volume is unknown from this brief.',
      parent: null,
      stale: false
    },
    {
      id: 'story-1',
      title: 'Daily Mill Gazette: "Riverloom Cuts Water Use 40%" (08:50)',
      kind: 'report',
      quote: 'Citing the Riverloom East rinse-recovery pilot brief, the mill reported a 40% cut in water use over the 30-day trial, dropping from 50 L/m to 30 L/m.',
      note: 'Fictional PS03 news report (1 of 5) repeating pilot-east. Headline compresses East per-metre intensity into overall water use without independent measurements.',
      parent: 'pilot-east',
      stale: false
    },
    {
      id: 'story-2',
      title: 'Loom & Fiber Weekly: "40% Water Savings Reported at Riverloom" (08:50)',
      kind: 'report',
      quote: 'According to Riverloom\'s East Mill pilot summary, the company achieved 40% water savings during Period 2 as per-metre usage declined from 50 L/m to 30 L/m.',
      note: 'Fictional PS03 industry bulletin (2 of 5) tracing directly to pilot-east. Not independent evidence and omits the 5,000 L to 6,000 L rise in East water volume.',
      parent: 'pilot-east',
      stale: false
    },
    {
      id: 'story-3',
      title: 'CleanTech News: "Riverloom Slashes Water Footprint by 40%" (08:50)',
      kind: 'report',
      quote: 'A pilot brief released by Riverloom shows a 40% reduction from 50 L/m to 30 L/m over two 30-day windows, prompting claims that the textile maker slashed its water footprint.',
      note: 'Fictional PS03 news story (3 of 5) derived solely from pilot-east. Broadens an East-only intensity ratio into a company-wide footprint claim.',
      parent: 'pilot-east',
      stale: false
    },
    {
      id: 'story-4',
      title: 'Riverloom press release: "Textile Maker Claims 40% Drop in Water Consumption" (08:50)',
      kind: 'report',
      quote: 'Based on the Riverloom East rinse-recovery pilot brief, Riverloom posted a 40% drop in water intensity (50 L/m down to 30 L/m) after doubling East cloth output to 200 m.',
      note: 'Fictional PS03 press release (4 of 5) relying on pilot-east. Headline conflates per-metre intensity with total consumption across Riverloom.',
      parent: 'pilot-east',
      stale: false
    },
    {
      id: 'story-5',
      title: 'Green Supply Brief: "Riverloom Pilot Delivers 40% Water Cut" (08:50)',
      kind: 'report',
      quote: 'Riverloom\'s East Mill pilot brief highlights a 40% cut in water needed per metre of fabric (50 L/m to 30 L/m), though no West Mill totals were included in the briefing.',
      note: 'Fictional PS03 newsletter blurb (5 of 5) referencing pilot-east. Repeats the same single pilot rather than adding an independent dataset.',
      parent: 'pilot-east',
      stale: false
    }
  ];

  var WEST_LOG_0856 = {
    id: 'west-water',
    title: 'West Mill Water Meter Log (08:56)',
    kind: 'record',
    quote: 'Fictional PS03 facility record (West Mill, matching 30-day windows): Period 1 metered water intake was 15,000 L; Period 2 metered water intake was 10,000 L. Scope: West Mill water volume only; West Mill cloth output is not tracked in this log.',
    note: 'Primary West site water volume log available at 08:56. Supports west1 = 15,000 L and west2 = 10,000 L (combined Riverloom volume 20,000 L to 16,000 L, down 20%); West cloth output remains unrecorded.',
    parent: null,
    stale: false
  };

  var WEST_LOG_0859_STALE_NOTE =
    'Superseded at 08:59 by west-correction, which replaces West Period 2 (10,000 L) with 13,000 L. Preserved in history as stale; Period 1 (15,000 L) remains unchanged.';

  var WEST_CORRECTION_0859 = {
    id: 'west-correction',
    title: 'West Mill Water Log Correction Notice (08:59)',
    kind: 'correction',
    quote: 'Fictional PS03 explicit correction to the 08:56 West Mill Water Meter Log: an unlogged 3,000 L bypass-line reading revises West Mill Period 2 water intake from 10,000 L to 13,000 L. Period 1 stays 15,000 L. This notice supersedes the 08:56 Period 2 reading; West cloth output remains unavailable.',
    note: 'Explicit 08:59 correction referencing west-water and marking the prior West log stale. Updates west2 to 13,000 L, giving combined Riverloom volume of 20,000 L to 19,000 L (down 5%); company-wide intensity stays unknown.',
    parent: 'west-water',
    stale: false
  };

  var UNIVERSITY_LETTER_0859 = {
    id: 'uni-letter',
    title: 'Northvale University Lab Confirmation Letter (08:59)',
    kind: 'letter',
    quote: 'Fictional PS03 university confirmation letter: Our textile lab independently verified East Mill loom batch tallies of 100 m of cloth in Period 1 and 200 m in Period 2. We did not inspect West Mill production or water meters and cannot verify company-wide water intensity.',
    note: 'Optional 08:59 expert confirmation (included when expert = true). Supports East cloth output (100 m to 200 m) alone; West cloth output and overall Riverloom water intensity remain unknown.',
    parent: null,
    stale: false
  };

  function cloneSource(source, overrides) {
    var copy = {
      id: source.id,
      title: source.title,
      kind: source.kind,
      quote: source.quote,
      note: source.note,
      parent: source.parent,
      stale: Boolean(source.stale)
    };
    if (overrides) {
      if (Object.prototype.hasOwnProperty.call(overrides, 'note')) {
        copy.note = overrides.note;
      }
      if (Object.prototype.hasOwnProperty.call(overrides, 'stale')) {
        copy.stale = Boolean(overrides.stale);
      }
    }
    return copy;
  }

  function snapshot(edition, expert = false) {
    if (!Number.isInteger(edition) || edition < 0 || edition > 2) {
      throw new RangeError('edition must be an integer 0, 1, or 2');
    }

    var includeExpert = Boolean(expert);
    var baseData = EDITION_DATA[edition];
    var data = {
      east1: baseData.east1,
      east2: baseData.east2,
      cloth1: baseData.cloth1,
      cloth2: baseData.cloth2,
      west1: baseData.west1,
      west2: baseData.west2
    };

    var sources = BASE_SOURCES_0850.map(function (src) {
      return cloneSource(src);
    });

    if (edition >= 1) {
      sources.push(
        edition >= 2
          ? cloneSource(WEST_LOG_0856, {
              note: WEST_LOG_0859_STALE_NOTE,
              stale: true
            })
          : cloneSource(WEST_LOG_0856)
      );
    }

    if (edition >= 2) {
      sources.push(cloneSource(WEST_CORRECTION_0859));
      if (includeExpert) {
        sources.push(cloneSource(UNIVERSITY_LETTER_0859));
      }
    }

    return {
      data: data,
      sources: sources
    };
  }

  var api = Object.freeze({
    snapshot: snapshot
  });

  global.RabbitEvidence = api;

  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  }
})(globalThis);

