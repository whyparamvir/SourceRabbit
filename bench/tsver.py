"""TSVer (EMNLP 2025) with SourceRabbit's split: the model selects data, code computes, then a verdict.

Usage: tsver.py DEV_OR_TEST_JSONL SYSTEM MODEL OUT    SYSTEM: ours | official
Output is scored by the benchmark's own compute_metrics.py. Dev was used for prompt design. Test was not.
"""
import collections, json, re, sys
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path
import pandas as pd
import yaml
HERE = Path(__file__).parent; sys.path.insert(0, str(HERE.parent))
import llm
ROOT = HERE.parent.parent / "external" / "TSVer"
TS = ROOT / "data" / "time_series"
CACHE = HERE / "cache"
META = json.loads((TS / "metadata.json").read_text(encoding="utf-8"))
CODES = yaml.safe_load((TS / "country_codes.yaml").read_text(encoding="utf-8"))
NAME = {c: n[0] for c, n in CODES.items()}
BY_NAME = {x.lower(): c for c, n in CODES.items() for x in n}
LABELS = ["Supported", "Cherry-Picking/Conflicting Evidence", "Refuted", "Not Enough Evidence"]


GROUPS = {k: v.split() for k, v in {
 "Africa": "DZA AGO BEN BWA BFA BDI CPV CMR CAF TCD COM COG COD CIV DJI EGY GNQ ERI SWZ ETH GAB GMB GHA GIN GNB KEN LSO LBR LBY MDG MWI MLI MRT MUS MAR MOZ NAM NER NGA RWA STP SEN SYC SLE SOM ZAF SSD SDN TZA TGO TUN UGA ZMB ZWE",
 "G7": "CAN FRA DEU ITA JPN GBR USA", "G20": "ARG AUS BRA CAN CHN FRA DEU IND IDN ITA JPN MEX RUS SAU ZAF KOR TUR GBR USA", "BRICS": "BRA RUS IND CHN ZAF",
 "European Union": "AUT BEL BGR HRV CYP CZE DNK EST FIN FRA DEU GRC HUN IRL ITA LVA LTU LUX MLT NLD POL PRT ROU SVK SVN ESP SWE",
 "Europe": "ALB AND AUT BLR BEL BIH BGR HRV CYP CZE DNK EST FIN FRA DEU GRC HUN ISL IRL ITA LVA LIE LTU LUX MLT MDA MCO MNE NLD MKD NOR POL PRT ROU RUS SMR SRB SVK SVN ESP SWE CHE UKR GBR",
 "OECD": "AUS AUT BEL CAN CHL COL CRI CZE DNK EST FIN FRA DEU GRC HUN ISL IRL ISR ITA JPN KOR LVA LTU LUX MEX NLD NZL NOR POL PRT SVK SVN ESP SWE CHE TUR GBR USA",
 "South Asia": "AFG BGD BTN IND MDV NPL PAK LKA", "ASEAN": "BRN KHM IDN LAO MYS MMR PHL SGP THA VNM",
 "Latin America": "ARG BOL BRA CHL COL CRI CUB DOM ECU SLV GTM HTI HND MEX NIC PAN PRY PER URY VEN", "East Africa": "BDI COM DJI ERI ETH KEN MDG MWI MUS MOZ RWA SYC SOM SSD TZA UGA ZMB ZWE", "West Africa": "BEN BFA CPV CIV GMB GHA GIN GNB LBR MLI MRT NER NGA SEN SLE TGO",
}.items()}


@lru_cache(None)
def series(name):
    d = pd.read_csv(TS / "csv" / (name + ".csv"), index_col=0)
    d.columns = [c.removeprefix("country/") for c in d.columns]
    d.index = [int(str(i)[:5].rstrip("-")) if re.match(r"-?\d", str(i)) else None for i in d.index]
    return d[[i is not None for i in d.index]].groupby(level=0).mean().sort_index()


SELECT = """You plan how to check a claim against time-series data. Do not judge the claim.

CLAIM: "{claim}"
CLAIMANT: {who}
DATE OF CLAIM: {date}

AVAILABLE SERIES (number | title | unit):
{catalog}

Choose only the series that measure what the claim is about: normally one, more only if the claim needs several quantities or a close variant could change the answer, never more than five. Prefer the exact quantity, denominator and population in the claim (share against absolute number, per person against total). Resolve "our country", a city or a politician to the country meant.
Return only JSON: {{"parts":["each separately checkable statement in the claim"],"series":[{{"n":0,"title":"exact title"}}],"countries":["English country names needed, including every comparator named"],"compare_all":true|false,"groups":[],"ranges":[{{"from":YYYY,"to":YYYY}}]}}
compare_all is true when the claim ranks a country, says only/first/highest/lowest or speaks of a continent, a bloc or the world.
groups: any of these the claim compares within or speaks for, otherwise []: {groups}.
ranges: the years the claim speaks about. For a present-tense claim use the year before the claim up to the claim year. For a trend use its start to its end. For "since" or a record use the whole span it covers."""

VERDICT = """Judge a claim using only the data and computed facts below.

CLAIM: "{claim}"
CLAIMANT: {who}
DATE OF CLAIM: {date}
PARTS: {parts}

EVIDENCE
{evidence}

Work through it: restate what the claim asserts (quantity, place, years, comparison). Convert units explicitly (per 1,000 to a ratio, yearly to per day, lakh = 100,000). For each part compare the stated figure with the data. Then choose one label.
- Supported: the data clearly supports the claim within a reasonable margin. Rounded or approximate figures in everyday speech are fine, such as 12% for 11.8%.
- Refuted: the data clearly contradicts the claim, or a central figure or part of it is materially wrong.
- Cherry-Picking/Conflicting Evidence: the claim matches some of the data, but other relevant years, countries or series in the evidence show the opposite or remove its point, or one part holds while another equally important part fails.
- Not Enough Evidence: the data lacks the year, place or quantity the claim depends on, so it cannot be checked. Data one or two years before a present-tense claim is still usable. If the available data already contradicts the claim decisively, choose Refuted instead.

Return only JSON: {{"reasoning":"short working with numbers","verdict":"","explanation":"two or three sentences quoting the decisive values and years"}}"""


def fmt(v):
    return f"{v:,.2f}" if abs(v) < 1e6 else f"{v:,.0f}"


def year_of(date):
    m = re.search(r"(19|20)\d\d", str(date)); return int(m.group()) if m else 2025


def evidence(plan, claim_year):
    """Everything numeric here is computed by code, including what is absent."""
    blocks, ranges = [], {}
    spans = [(int(r["from"]), int(r["to"])) for r in plan["ranges"]] or [(claim_year - 1, claim_year)]
    lo, hi = min(a for a, _ in spans), max(b for _, b in spans)
    codes = [BY_NAME[c.lower()] for c in plan["countries"] if c.lower() in BY_NAME]
    for n in plan["series"]:
        m = META[n]; name = m["filename"].removesuffix(".csv"); d = series(name)
        d = d[d.index <= claim_year + 1]
        ranges[name] = [{"from": a, "to": b} for a, b in spans]
        out = [f"SERIES: {m['title']} | unit: {m['unit']}\n{m['description']}"]
        for c in codes:
            if c not in d or d[c].dropna().empty:
                out.append(f"{NAME[c]}: NO DATA in this series."); continue
            v = d[c].dropna(); w = v[(v.index >= lo) & (v.index <= hi)]
            out.append(f"{NAME[c]}: data exist for {len(v)} years, {v.index[0]} to {v.index[-1]}.")
            for a, b in spans:
                gone = [y for y in (a, b) if y not in v.index]
                if gone: out.append(f"  No value for {', '.join(map(str, dict.fromkeys(gone)))}.")
            if w.empty:
                near = v.iloc[[abs(v.index.values - lo).argmin()]]
                out.append(f"  No value within {lo}-{hi}. Nearest: {near.index[0]} = {fmt(near.iloc[0])}. Latest: {v.index[-1]} = {fmt(v.iloc[-1])}.")
                continue
            shown = w if len(w) <= 40 else w.iloc[sorted({round(i * (len(w) - 1) / 39) for i in range(40)})]
            out.append("  " + "; ".join(f"{y}: {fmt(x)}" for y, x in shown.items()))
            a, b = w.iloc[0], w.iloc[-1]
            if len(w) > 1:
                out.append(f"  Change {w.index[0]} to {w.index[-1]}: {fmt(a)} to {fmt(b)}, difference {b - a:+,.2f}" + (f", {100 * (b - a) / a:+.1f}%" if a else "") + f". Mean {fmt(w.mean())}, sum {fmt(w.sum())}.")
                out.append(f"  Within range: max {fmt(w.max())} in {w.idxmax()}, min {fmt(w.min())} in {w.idxmin()}.")
            if len(v) > len(w):
                before = v[v.index < lo].tail(5)
                if len(before): out.append("  Earlier context: " + "; ".join(f"{y}: {fmt(x)}" for y, x in before.items()))
                out.append(f"  Whole record: max {fmt(v.max())} in {v.idxmax()}, min {fmt(v.min())} in {v.idxmin()}.")
        if plan["compare_all"]:
            year = next((y for y in range(hi, lo - 6, -1) if y in d.index and d.loc[y].notna().sum() > 3), None)
            if year:
                r = d.loc[year].dropna().sort_values(ascending=False); r = r[[c for c in r.index if c in NAME]]
                out.append(f"  All places in {year} ({len(r)} with data). Highest: " + ", ".join(f"{NAME[c]} {fmt(x)}" for c, x in r.head(12).items()) + ". Lowest: " + ", ".join(f"{NAME[c]} {fmt(x)}" for c, x in r.tail(12).items()) + ".")
                for c in codes:
                    if c in r.index: out.append(f"  {NAME[c]} ranks {int((r > r[c]).sum()) + 1} of {len(r)} from highest, tied with {int((r == r[c]).sum()) - 1}.")
        for g in plan["groups"]:
            year = next((y for y in range(hi, lo - 6, -1) if y in d.index and d.loc[y].reindex(GROUPS[g]).notna().sum() > len(GROUPS[g]) / 3), None)
            if year:
                r = d.loc[year].reindex(GROUPS[g]).dropna().sort_values(ascending=False)
                out.append(f"  {g} in {year} ({len(r)} of {len(GROUPS[g])} members with data), high to low: " + ", ".join(f"{NAME[c]} {fmt(x)}" for c, x in r.items()) + f". Unweighted mean {fmt(r.mean())}, median {fmt(r.median())}, sum {fmt(r.sum())}.")
        blocks.append("\n".join(out))
    return "\n\n".join(blocks), ranges


def ask(prompt, model, check, tokens=9000, **kw):
    for seed in range(3):
        try:
            return check(llm.loads(llm.chat(model, prompt, as_json=True, max_tokens=tokens, seed=seed, cache=CACHE, **kw)[0]))
        except (ValueError, KeyError, TypeError, AttributeError, IndexError):
            continue
    raise ValueError("no valid answer")


def ours(c, model, votes=1):
    effort = {"effort": "low"} if "glm" in model else {}
    def plan_ok(p):
        titles = {m["title"].lower(): i for i, m in enumerate(META)}
        ids = [titles.get(str(x.get("title", "")).lower().strip(), int(x["n"])) for x in p["series"]][:5]; assert ids and all(0 <= i < len(META) for i in ids)
        return dict(parts=p.get("parts", []), series=list(dict.fromkeys(ids)), countries=[str(x) for x in p.get("countries", [])], compare_all=bool(p.get("compare_all")), groups=[g for g in p.get("groups") or [] if g in GROUPS], ranges=[r for r in p.get("ranges", []) if str(r.get("from", "")).isdigit() and str(r.get("to", "")).isdigit()])
    base = dict(claim=c["Claim"], who=c["Claimant"], date=c["Date"])
    catalog = "\n".join(f"{i} | {m['title']} | {m['unit']}" for i, m in enumerate(META))
    plan = ask(SELECT.format(catalog=catalog, groups=", ".join(GROUPS), **base), model, plan_ok, expect=300, **effort)
    text, ranges = evidence(plan, year_of(c["Date"]))
    def ok(v):
        label = next(l for l in LABELS if l.lower()[:8] == str(v["verdict"]).lower()[:8]); return label, str(v["explanation"]), str(v.get("reasoning", ""))
    answers = [ask(VERDICT.format(parts=json.dumps(plan["parts"], ensure_ascii=False), evidence=text, **base) + (f"\n\nReview {i + 1}." if i else ""), model, ok, expect=600) for i in range(votes)]
    top = collections.Counter(a[0] for a in answers).most_common(1)[0][0]
    return dict(PredictedTimeSeries=[META[n]["title"] for n in plan["series"]], PredictedCountries=plan["countries"], PredictedTimeRanges=ranges, Verdict=top, Explanation=next(a[1] for a in answers if a[0] == top), votes=[a[0] for a in answers])


def official(c, model):
    """The authors' prompts and parsing, unmodified, with only the transport replaced."""
    import predict as P
    data = loader(); inp = {k: c[k] for k in ("Claim", "Claimant", "Date")}; meta = data.get_tseries_metadata()
    s = P.predict_relevant_tseries(None, model, inp, meta); places = P.predict_relevant_countries(None, model, data, inp, meta, s)
    r = P.predict_relevant_time_ranges(None, model, data, inp, meta, s); f = P.predict_verdicts_and_explanations(None, model, data, inp, r, places, False)
    return dict(PredictedTimeSeries=s, PredictedCountries=places, PredictedTimeRanges=r, Verdict=f["verdict"], Explanation=f["explanation"])


@lru_cache(None)
def loader():
    import predict as P
    data = P.TSVerDataLoader(str(ROOT / "data" / "tsver_test.jsonl"))
    import copy, threading  # cache file parsing only, outputs are unchanged
    meta, load, full, lock = data.get_tseries_metadata(), data._load_tserie, {}, threading.Lock()
    data.get_tseries_metadata = lambda: {k: dict(v) for k, v in meta.items()}
    def cached(path, filter_countries=None, filter_years=None):
        with lock:
            if path not in full: full[path] = load(path)
        d = full[path]
        if filter_countries: d = d[d["Country"].isin(filter_countries)]
        return d[d["Date"].isin(filter_years)] if filter_years else d
    data._load_tserie = cached
    return data


def main(path, system, model, out):
    rows = [json.loads(l) for l in open(path, encoding="utf-8")]
    if system == "official":
        sys.path.insert(0, str(ROOT / "baseline"))
        import types; sys.modules.setdefault("openai", types.SimpleNamespace(OpenAI=None))
        import predict as P
        count = collections.Counter()
        def query(_c, name, prompt):
            count[prompt] += 1
            return llm.chat(name, prompt, max_tokens=16000, temperature=.01, seed=count[prompt] - 1, cache=CACHE)[0]
        P.query_model = query; loader()
    def one(c):
        try:
            r = ours(c, model, int(system[4:] or 1)) if system.startswith("ours") else official(c, model)
        except Exception as e:
            r = dict(PredictedTimeSeries=None, PredictedCountries=None, PredictedTimeRanges=None, Verdict="Error", Explanation=None, ErrorMessage=type(e).__name__ + ": " + str(e)[:200])
        return {**{k: c[k] for k in ("Claim", "Claimant", "Date")}, **r}
    with ThreadPoolExecutor(70) as pool:
        res = list(pool.map(one, rows))
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    Path(out).write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in res) + "\n", encoding="utf-8")
    from sklearn.metrics import f1_score
    norm = lambda v: next((l for l in LABELS if str(v).strip().strip("*").lower()[:8] == l.lower()[:8]), "Error")
    g, p = [c["Verdict"] for c in rows], [norm(r["Verdict"]) for r in res]
    print(system, model, len(rows), "accuracy", round(100 * sum(a == b for a, b in zip(g, p)) / len(g), 2), "macro-F1", round(100 * f1_score(g, p, labels=LABELS, average="macro", zero_division=0), 2), "errors", p.count("Error"), {r.get("ErrorMessage") for r in res if r["Verdict"] == "Error"}, llm.USAGE, flush=True)
    return rows, res, p


if __name__ == "__main__":
    rows, res, p = main(*sys.argv[1:5])
    if "dev" in sys.argv[1]:
        for c, r, q in zip(rows, res, p):
            if q != c["Verdict"]: print("-", c["Claim"][:150].encode("ascii", "replace").decode(), "| want", c["Verdict"], "| got", q, "|", str(r["Explanation"])[:260].encode("ascii", "replace").decode())
