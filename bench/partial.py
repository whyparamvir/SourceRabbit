"""Compare methods only on items both of them answered, because the API plan ran out mid-run."""
import json, sys, collections
from pathlib import Path
HERE = Path(__file__).parent; sys.path[:0] = [str(HERE)]
from stats import interval, mcnemar, LABELS
from run import score
R = HERE / "results"
def answered(r): return not r["pred"].startswith("error")
load = lambda m: json.load(open(R / f"test-{m}-mistral-small-2603.json", encoding="utf-8"))["rows"]
live = json.load(open(R / "replay/live-ours.json", encoding="utf-8"))["rows"]
print("ours answered", sum(map(answered, live)), "of", len(live), score([r for r in live if answered(r)]))
g = collections.defaultdict(list)
for r in live:
    if answered(r): g[r["case"]].append(r["pred"] == r["gold"])
print("ours CI", interval(g.values()))
for m in ("direct", "cot", "pot", "vote"):
    f = R / f"test-{m}-mistral-small-2603.json"
    if not f.exists(): print(m, "no file"); continue
    rows = load(m); both = [(a, b) for a, b in zip(live, rows) if answered(a) and answered(b)]
    print(m, "answered", sum(map(answered, rows)), "shared", len(both))
    if both:
        print("   ours", score([a for a, _ in both])); print("   them", score([b for _, b in both])); print("  ", mcnemar([a["pred"] == a["gold"] for a, _ in both], [b["pred"] == b["gold"] for _, b in both]))
gold = [json.loads(l) for l in open(HERE.parent.parent / "external/TSVer/data/tsver_test_v1.jsonl", encoding="utf-8")]
norm = lambda v: next((l for l in LABELS if str(v).strip().strip("*[]#").strip().lower()[:8] == l.lower()[:8]), "Error")
runs = {f.stem: [json.loads(l) for l in open(f, encoding="utf-8")] for f in (R / "tsver").glob("test-*.jsonl")}
main = [norm(r["Verdict"]) for r in runs["test-ours3-glm"]]
for k, rr in runs.items():
    p = [norm(r["Verdict"]) for r in rr]; done = [i for i, r in enumerate(rr) if "offline" not in str(r.get("ErrorMessage"))]
    acc = lambda q: round(100 * sum(q[i] == gold[i]["Verdict"] for i in done) / max(1, len(done)), 2)
    print(k, "answered", len(done), "accuracy on those", acc(p), "| ours3 on the same", acc(main), mcnemar([main[i] == gold[i]["Verdict"] for i in done], [p[i] == gold[i]["Verdict"] for i in done]), collections.Counter(str(r.get("ErrorMessage"))[:60] for r in rr).most_common(4))
