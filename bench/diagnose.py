"""Split pipeline errors into claim reading and document reading. Usage: diagnose.py SPLIT MODEL"""
import collections, json, sys
from pathlib import Path
HERE = Path(__file__).parent; sys.path[:0] = [str(HERE), str(HERE.parent)]
import run, pipeline
from kernel import frac, INF
split, model = sys.argv[1:3]
d = json.load(open(HERE / f"results/{split}-ours-{model}.json", encoding="utf-8"))
cases = {c["id"]: c for c in map(json.loads, open(HERE / f"quietshift-{split}.jsonl", encoding="utf-8"))}
claim_bad = [r for r in d["rows"] if not r["read"] or {k: r["read"].get(k) for k in r["claim"]} != r["claim"]]
print("claims misread", len(claim_bad), "of", len(d["rows"]))
print(collections.Counter(k for r in claim_bad for k in r["claim"] if (r["read"] or {}).get(k) != r["claim"][k]))
for r in claim_bad[:10]: print("  ", r["gold"], r["headline"], "\n      want", r["claim"], "\n      got ", r["read"])
bad = 0
for c in cases.values():
    res = run.prepare(c, model); ev = res["evidence"]; wrong = []
    for s, k, p, o in c["options"]:
        want = sorted((frac(a), INF if b is None else frac(b)) for a, b in o)
        scale = 1
        got = sorted(ev.get(s, k, p)) if s in ev.sites else "no site"
        if got != want: wrong.append((s, k, p, [tuple(map(float, x)) for x in want], got if isinstance(got, str) else [tuple(map(float, x)) for x in got]))
    if wrong or not res["complete"]:
        bad += 1
        if bad <= 6: print(c["id"], c["pattern"], "complete", res["complete"], wrong[:3], res["notes"][:2])
print("packets misread", bad, "of", len(cases))
