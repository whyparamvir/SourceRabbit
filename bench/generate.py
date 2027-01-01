"""QuietShift: synthetic newsroom packets where a small change in wording changes the answer.

Worlds and answers are symbolic and come from oracle.py. An LLM only rewrites facts as
documents and claims as headlines. All names are fictional. Usage: generate.py SPLIT N SEED
"""
import json, random, re, sys
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path
HERE = Path(__file__).parent
sys.path[:0] = [str(HERE), str(HERE.parent)]
import llm, oracle

WRITER = "zai-glm-5-4"
# name, what is used, unit, big unit (x1000), what is produced, unit, site word, site names, firm
DOMAINS = {
 "dev": [
  ("textiles", "water", "litres", "kilolitres", "cloth", "metres", "mill", ["East", "West", "Harbour", "Hill"], "Riverloom"),
  ("bakeries", "electricity", "kWh", "MWh", "bread", "loaves", "bakery", ["Quayside", "Market", "Orchard", "Station"], "Crumbwell"),
  ("greenhouses", "gas", "kWh", "MWh", "tomatoes", "crates", "greenhouse", ["Alder", "Birch", "Cedar", "Dogwood"], "Vinefold"),
 ],
 "test": [
  ("couriers", "carbon emissions", "kg CO2e", "tonnes CO2e", "deliveries", "parcels", "route", ["Northline", "Southline", "Coastal", "Valley"], "Parcelwren"),
  ("breweries", "water", "litres", "kilolitres", "beer", "casks", "brewery", ["Old Dock", "Millrace", "Foundry", "Abbey"], "Tarnhop"),
  ("hospitals", "clinical waste", "kg", "tonnes", "care", "patient-days", "hospital", ["St Maren", "Lakeview", "Ashgrove", "Kingsmead"], "Fennor Health"),
  ("buses", "diesel", "litres", "kilolitres", "service", "route-kilometres", "depot", ["Ringway", "Elmfield", "Portside", "Castle"], "Loopline Buses"),
  ("data centres", "electricity", "kWh", "MWh", "computing", "server-hours", "data centre", ["Fjord", "Mesa", "Delta", "Tundra"], "Nimbuskeep"),
  ("farms", "fertiliser", "kg", "tonnes", "grain", "bushels", "farm", ["Larkfield", "Brook", "Highmoor", "Saltmarsh"], "Greyacre"),
  ("laundries", "detergent", "litres", "kilolitres", "laundry", "loads", "laundry", ["Canal", "Viaduct", "Gasworks", "Tower"], "Pressfold"),
 ],
}
PATTERNS = ["full", "missing_use", "missing_output", "correction", "conflict", "bounded", "partial"]
METRICS, OPS = ("use", "output", "ratio"), ("eq", "eq", "gte", "gt", "lte", "direction", "direction")


def world(rng, sites):
    w = {}
    for s in sites:
        a, b = rng.randrange(20, 200) * 50, rng.randrange(10, 90) * 10
        w[s, "use", 1], w[s, "output", 1] = a, b
        w[s, "use", 2] = max(50, round(a * rng.choice([.4, .5, .6, .7, .8, .9, 1, 1.1, 1.2, 1.3, 1.5]) / 50) * 50)
        w[s, "output", 2] = max(10, round(b * rng.choice([.6, .8, .9, 1, 1.2, 1.5, 2]) / 10) * 10)
    return w


def change(w, sites, scope, metric):
    group = sites if scope == "all" else [scope]
    t = lambda k, p: sum(w[s, k, p] for s in group)
    a, b = [(t("use", p) / t("output", p) if metric == "ratio" else t(metric, p)) for p in (1, 2)]
    return (b - a) / a * 100


def case(rng, split, i):
    dom = rng.choice(DOMAINS[split]); name, used, unit, big, made, made_unit, kind, names, firm = dom
    while True:
        sites = rng.sample(names, rng.choice([2, 2, 2, 3, 3, 4]))
        w, pattern = world(rng, sites), PATTERNS[i % len(PATTERNS)]
        pilot = rng.choice(sites)
        pct = change(w, sites, pilot, "ratio")
        if abs(pct) >= 8 and abs(abs(pct) - round(abs(pct))) < .2: break
    opts = {c: [(v, v)] for c, v in w.items()}
    other = rng.choice([s for s in sites if s != pilot])
    docs, n = [], 0
    def doc(role, facts, source=None):
        docs.append(dict(id=f"D{len(docs) + 1}", role=role, facts=facts, source=source)); return docs[-1]["id"]
    def reading(s, k, p, v=None):
        v = w[s, k, p] if v is None else v
        if k == "use" and s in kilo: return f"{s} {kind}, period {p}: {v / 1000:g} {big} of {used}"
        return f"{s} {kind}, period {p}: {v:,} {unit if k == 'use' else made_unit} of {used if k == 'use' else made}"
    kilo = {s for s in sites if rng.random() < .2}
    doc("scope note", [f"{firm} operates exactly these {len(sites)} {kind} sites and no others: {', '.join(sites)}.", "Period 1 and period 2 are two consecutive, equal 30-day reporting periods.", "No measurements in this note."])
    hide = set()
    if pattern in ("missing_use", "bounded"): hide = {(other, "use", 1), (other, "use", 2)}
    if pattern == "missing_output": hide = {(other, "output", 1), (other, "output", 2)}
    if pattern == "partial": hide = {(other, "use", 2)}
    wrong = None
    if pattern in ("correction", "conflict"):
        wrong = (other, "use", 2); v = w[wrong]
        bad = max(50, round(v * rng.choice([.5, .6, .7, 1.4, 1.6]) / 50) * 50)
        if bad == v: bad += 500
    logs = {}
    for s in sites:
        facts = [reading(s, "use", p, bad if wrong == (s, "use", p) else None) for p in (1, 2) if (s, "use", p) not in hide]
        if pattern == "partial" and s == other: facts.append("The period 2 reading has not been supplied.")
        if facts: logs[s] = doc("meter log (original measurement by the site)", facts)
        facts = [reading(s, "output", p) for p in (1, 2) if (s, "output", p) not in hide]
        if facts: doc("production ledger (original measurement by the site)", facts)
    for c in hide: opts[c] = [(0, None)]
    if pattern == "correction":
        doc("correction notice issued by the site", [f"This notice replaces the period 2 {used} figure in document {logs[other]}.", "Corrected figure: " + reading(*wrong), "The earlier document remains online. No other figure changes."])
    if pattern == "conflict":
        opts[wrong] = [(w[wrong], w[wrong]), (bad, bad)]
        doc("second independent meter log (original measurement by an outside inspector)", [f"The inspector read the same meter at the same time as document {logs[other]}.", reading(*wrong), "Neither document replaces the other. The discrepancy has not been explained."])
    if pattern == "bounded":
        for p in (1, 2):
            v = w[other, "use", p]
            lo, hi = max(0, round(v * rng.choice([0, .5, .8]) / 50) * 50), round(v * rng.choice([1.1, 1.3, 1.8]) / 50 + 1) * 50
            opts[other, "use", p] = [(lo, hi)]
            fact = f"{other} {kind}, period {p}: {used} was no more than {hi:,} {unit}" + (f" and no less than {lo:,} {unit}" if lo else "")
            bounds = facts + [fact] if p == 2 else [fact]; facts = bounds
        doc("certified range statement (original, exact readings not released)", bounds)
    way = "cut" if pct < 0 else "raised"
    brief = doc("pilot brief by the company", [f"At the {pilot} {kind}, {used} per unit of {made} {'fell' if pct < 0 else 'rose'} by {abs(pct):.0f}% between period 1 and period 2.", f"The brief covers the {pilot} {kind} only."])
    for _ in range(rng.choice([2, 3, 5])):
        doc(rng.choice(["news article", "press release", "industry bulletin", "newsletter"]), [f"States that {firm} {way} {used} by {abs(pct):.0f}%.", f"Attributes the figure to the company's pilot brief ({brief}).", "Contains no measurement of its own."], brief)
    if rng.random() < .4:
        doc("letter from a university team", [f"The team independently verified how many {made_unit} of {made} the {pilot} {kind} produced in each period. It did not examine {used}.", "Gives no figures."])
    if rng.random() < .5:
        s = rng.choice(sites)
        doc("older archive record", [f"{s} {kind} in the same season three years earlier (not period 1 or period 2): {rng.randrange(20, 200) * 50:,} {unit} of {used}."])
    rng.shuffle(docs)
    # Claims: sample widely, then keep a balanced set that shares wording where possible.
    pool = {"supported": [], "contradicted": [], "unknown": []}
    for _ in range(50):
        scope = rng.choice(["all", "all", "all", "each", *sites]); metric = rng.choices(METRICS, [4, 1, 3])[0]; op = rng.choice(OPS)
        real = change(w, sites, scope if scope != "each" else pilot, metric)
        r = rng.random()
        p = abs(pct) if r < .35 else abs(real) if r < .7 else rng.choice([5, 10, 15, 20, 25, 30, 40, 50])
        p = round(p)
        if op in ("gte", "gt") and r >= .35: p = max(3, p - rng.choice([2, 5]))
        if op == "lte": p += rng.choice([0, 3])
        d = ("down" if (pct if r < .35 else real) < 0 else "up") if rng.random() < .8 else rng.choice(["down", "up"])
        if op == "direction" and real == 0 and rng.random() < .7: d = "flat"
        if op != "direction" and not 3 <= p <= 95: continue
        claim = dict(scope=scope, metric=metric, op=op, direction=d, percent=None if op == "direction" else str(p))
        gold = oracle.answer(claim, sites, opts, rng, 200)
        # Stay clear of boundary cases, where readers could reasonably differ on rounding.
        if op != "direction" and gold != "unknown" and not hide and scope != "each":
            for alt in ([(w[c], w[c]) for c in w],):
                if abs(abs(real) - p) < 1.5 and not (op == "eq" and abs(abs(real) - p) < .3): gold = None
        if gold and claim not in pool[gold]: pool[gold].append(claim)
    claims = []
    order = ["supported", "contradicted", "unknown"]; rng.shuffle(order)
    for g in order + order:
        if pool[g] and len(claims) < 3:
            claims.append(dict(claim=pool[g].pop(0), gold=g))
    return dict(id=f"{split}-{i}", split=split, domain=name, pattern=pattern, firm=firm, kind=kind, used=used, unit=unit, big=big, made=made, made_unit=made_unit,
                sites=sites, options=[[*c, [[a, b] for a, b in o]] for c, o in opts.items()], docs=docs, claims=claims)


def build(job):
    split, seed, i = job
    return case(random.Random(f"{split}-{seed}-{i}"), split, i)


def canonical(c, k):
    who = {"all": f"{c['firm']} overall, all {c['kind']} sites added together", "each": f"each individual {c['firm']} {c['kind']} site, separately"}.get(k["scope"], f"the {k['scope']} {c['kind']} only")
    what = {"use": f"total {c['used']} used or produced", "output": f"total {c['made']} output ({c['made_unit']})", "ratio": f"{c['used']} per unit of {c['made']} (per {c['made_unit']})"}[k["metric"]]
    size = {"direction": "", "eq": f" by {k['percent']}%", "gte": f" by at least {k['percent']}%", "gt": f" by more than {k['percent']}%", "lte": f" by some amount up to at most {k['percent']}%"}[k["op"]]
    return f"{who}: {what} {({'down': 'fell', 'up': 'rose', 'flat': 'did not change'})[k['direction']]}{size} from period 1 to period 2"


STYLES = ["terse local newspaper copy", "chatty trade newsletter", "formal corporate prose", "plain government-style record keeping", "a mix of memo, table and email formats"]


HEADLINE_STYLE = " Write like a newspaper sub-editor: 6 to 16 words, punchy and idiomatic, varied verbs and word order. Never mention periods, never write 'added together', 'combined total' or 'alone', and do not explain the scope, just make it unmistakable."
AUDITOR = "deepseek-v4-1-flash-1017"  # different model family from the writer and from the evaluated models


def plain(c, k):
    who = {"all": f"{c['firm']} as a whole", "each": f"every {c['firm']} {c['kind']}, individually"}.get(k["scope"], f"the {k['scope']} {c['kind']}")
    what = {"use": f"total {c['used']}", "output": f"total {c['made']} ({c['made_unit']})", "ratio": f"{c['used']} per unit of {c['made_unit']}"}[k["metric"]]
    size = {"direction": ", size not stated", "eq": f" by {k['percent']}%", "gte": f" by at least {k['percent']}%", "gt": f" by more than {k['percent']}%", "lte": f" by at most {k['percent']}%"}[k["op"]]
    return f"{who}: {what} {({'down': 'fell', 'up': 'rose', 'flat': 'did not change'})[k['direction']]}{size}"


def audit(job):
    """Independent check that a headline means its statement. Runs before any method is evaluated."""
    c, k = job
    t, _ = llm.chat(AUDITOR, f"""Intended meaning: {plain(c, k['claim'])}
Headline: {k['headline']}
Background: {c['firm']} has these {c['kind']} sites: {', '.join(c['sites'])}. A headline that names one site is about that site.
Would an ordinary newspaper reader take the headline to mean the intended meaning? Answer false only for a material difference: another or an unclear who (whole organisation, every site individually, one site), total against per-unit rate, opposite direction, or a different size or bound. Phrases like "between periods" or "total" are fine. Return only JSON {{"same": true|false, "problem": ""}}.""", as_json=True, max_tokens=4000, cache=HERE / "cache")
    try:
        return llm.loads(t)["same"] is True
    except (ValueError, KeyError):
        return False


def write(c):
    style = STYLES[int(c["id"].split("-")[1]) % len(STYLES)]
    prompt = f"""Write a fictional document packet. Return only JSON: {{"docs": {{"D1": "...", ...}}, "headlines": ["...", ...]}}.

DOCUMENTS. Turn each fact list into one realistic document of 30-110 words, matching its type. Overall style: {style}. Vary structure and vocabulary between documents. Measurements may be prose, a small text table or a list. Keep every stated number and unit exactly. Keep site names. Refer to other documents by their id when the facts do. State every fact, add no other measurements, percentages, totals or comparisons, and never say what is missing unless the facts do. Do not mention "facts".
{json.dumps([dict(id=d['id'], type=d['role'], facts=d['facts']) for d in c['docs']], ensure_ascii=False)}

HEADLINES. Rewrite each statement as one natural news sentence. Keep its meaning exactly: which site or whether the company as a whole or each site separately, whether it is a total or a per-unit rate, direction, and percentage with any "at least / more than / at most". Vary vocabulary freely (slashed, edged up, per parcel, group-wide, every depot...). Do not mention periods if natural wording works without them. Avoid words that leave the scope or the measure ambiguous.{HEADLINE_STYLE if c["split"] == "test" else ""}
{json.dumps([canonical(c, k['claim']) for k in c['claims']], ensure_ascii=False)}"""
    for seed in range(4):
        try:
            text, _ = llm.chat(WRITER, prompt, as_json=True, max_tokens=9000, temperature=.7, seed=seed, effort="low", cache=HERE / "cache")
            out = llm.loads(text)
            assert set(out["docs"]) == {d["id"] for d in c["docs"]} and len(out["headlines"]) == len(c["claims"])
            for d in c["docs"]:
                body = out["docs"][d["id"]].replace(",", "").replace("\u202f", "").replace(" ", "").lower()
                for f in d["facts"]:
                    for v in re.findall(r"(?<![\w.])\d[\d,]{2,}(?:\.\d+)?|\d+\.\d+", f):
                        assert v.replace(",", "") in body
            for h, k in zip(out["headlines"], c["claims"]):
                assert k["claim"]["percent"] or not re.search(r"\d\s*(%|per ?cent)", h)
                assert k["claim"]["percent"] is None or re.search(r"\b" + k["claim"]["percent"] + r"\b", h)
        except (AssertionError, KeyError, ValueError, TypeError, AttributeError):
            continue
        for d in c["docs"]: d["text"] = out["docs"][d["id"]]
        for h, k in zip(out["headlines"], c["claims"]): k["headline"] = h
        return c
    return None


if __name__ == "__main__":
    split, n, seed = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
    with ProcessPoolExecutor(7) as pool:
        cases = list(pool.map(build, [(split, seed, i) for i in range(n)], chunksize=4))
    with ThreadPoolExecutor(60) as pool:
        done = list(pool.map(write, cases))
    good = [c for c in done if c]
    jobs = [(c, k) for c in good for k in c["claims"]]
    with ThreadPoolExecutor(40) as pool:
        verdicts = list(pool.map(audit, jobs))
    print("headline audit: kept", sum(verdicts), "of", len(jobs))
    for (c, k), ok in zip(jobs, verdicts):
        if not ok:
            c["claims"].remove(k); print("  dropped:", canonical(c, k["claim"]), "|", k["headline"])
    good = [c for c in good if c["claims"]]
    (HERE / f"quietshift-{split}.jsonl").write_text("\n".join(json.dumps(c, ensure_ascii=False) for c in good) + "\n", encoding="utf-8")
    from collections import Counter
    print(split, len(good), "of", n, Counter(k["gold"] for c in good for k in c["claims"]), Counter(c["pattern"] for c in good), llm.USAGE)
