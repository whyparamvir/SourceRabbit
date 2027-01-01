"""Confidence intervals and paired tests from saved results. Writes results/summary.json for the site."""
import collections, json, random, sys
from math import comb
from pathlib import Path
HERE = Path(__file__).parent; R = HERE / "results"; sys.path.insert(0, str(HERE))
from run import score
LABELS = ["Supported", "Cherry-Picking/Conflicting Evidence", "Refuted", "Not Enough Evidence"]


def interval(groups, seed=0, n=4000):
    """Bootstrap over independent groups (packets or claims)."""
    rng = random.Random(seed); g = list(groups); out = []
    for _ in range(n):
        s = [g[rng.randrange(len(g))] for _ in g]; out.append(100 * sum(map(sum, s)) / sum(map(len, s)))
    out.sort(); return [round(out[int(n * .025)], 1), round(out[int(n * .975)], 1)]


def mcnemar(a, b):
    """Exact two-sided p from discordant pairs."""
    x = sum(p and not q for p, q in zip(a, b)); y = sum(q and not p for p, q in zip(a, b)); n = x + y
    return dict(only_first=x, only_second=y, p=min(1.0, 2 * sum(comb(n, i) for i in range(min(x, y) + 1)) / 2 ** n) if n else 1.0)


def main():
    out = dict(quietshift=[], tsver=[])
    rows = {}
    for f in sorted(R.glob("test-*.json")):
        d = json.loads(f.read_text(encoding="utf-8")); rows[d["method"], d["model"]] = d["rows"]
        groups = collections.defaultdict(list)
        for r in d["rows"]: groups[r["case"]].append(r["pred"] == r["gold"])
        pattern = collections.defaultdict(list)
        for r in d["rows"]: pattern[r["pattern"]].append(r["pred"] == r["gold"])
        out["quietshift"].append(dict(method=d["method"], model=d["model"], ci=interval(groups.values()), **{**score(d["rows"]), "errors": sum(r["pred"].startswith("error") for r in d["rows"])}, patterns={k: round(100 * sum(v) / len(v), 1) for k, v in pattern.items()}))
    for (m, model), rr in rows.items():
        mine = {(r["case"], r["headline"]): r for r in rows.get(("ours", model), []) if not r["pred"].startswith("error")}
        pairs = [(mine[r["case"], r["headline"]], r) for r in rr if (r["case"], r["headline"]) in mine and not r["pred"].startswith("error")]
        if pairs and m != "ours":  # same model, same headline, both answered
            t = {"n": len(pairs), **mcnemar([a["pred"] == a["gold"] for a, _ in pairs], [b["pred"] == b["gold"] for _, b in pairs])}
            next(x for x in out["quietshift"] if (x["method"], x["model"]) == (m, model))["vs_ours"] = t
    norm = lambda v: next((l for l in LABELS if str(v).strip().strip("*[]").strip().lower()[:8] == l.lower()[:8]), "Error")
    hits = {}
    for version in ("v1", "v2"):
        gold = [json.loads(l)["Verdict"] for l in open(HERE.parent.parent / f"external/TSVer/data/tsver_test{'_v1' if version == 'v1' else ''}.jsonl", encoding="utf-8")]
        for f in sorted((R / "tsver").glob("test-*.jsonl")):
            p = [norm(json.loads(l)["Verdict"]) for l in open(f, encoding="utf-8")]; ok = [a == b for a, b in zip(p, gold)]
            if version == "v1": hits[f.stem] = ok
            out["tsver"].append(dict(run=f.stem, labels=version, n=len(ok), accuracy=round(100 * sum(ok) / len(ok), 2), ci=interval([[x] for x in ok]), errors=p.count("Error")))
    pairs = [("test-ours3-glm", "test-official-glm"), ("test-ours-large2512", "test-official-large2512")]
    out["tsver_paired"] = {f"{a} vs {b}": mcnemar(hits[a], hits[b]) for a, b in pairs if a in hits and b in hits}
    (R / "summary.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
    for x in out["quietshift"]: print({k: v for k, v in x.items()})
    for x in out["tsver"]: print(x)
    print(out["tsver_paired"])


if __name__ == "__main__": main()
