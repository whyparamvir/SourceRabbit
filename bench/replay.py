"""Score the saved model answers again with today's code. No network. usage: replay.py MODEL EVERY [OUT]"""
import json, os, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
os.environ["LLM_OFFLINE"] = "1"
HERE = Path(__file__).parent; sys.path[:0] = [str(HERE), str(HERE.parent)]
import llm, run
model, every = sys.argv[1], int(sys.argv[2])
cases = [json.loads(l) for l in (HERE / "quietshift-test.jsonl").read_text(encoding="utf-8").splitlines()][::every]
def one(job):
    c, k = job
    try: pred = run.ours(c, k, model)
    except llm.LLMError: pred = "error:not saved"
    return dict(case=c["id"], headline=k["headline"], gold=k["gold"], pred=pred)
with ThreadPoolExecutor(8) as pool: rows = list(pool.map(one, [(c, k) for c in cases for k in c["claims"]]))
done = [r for r in rows if not r["pred"].startswith("error")]
print(model, "answered", len(done), "of", len(rows), "right", sum(r["pred"] == r["gold"] for r in done), "unsupported approved", sum(r["pred"] == "supported" != r["gold"] for r in done))
if len(sys.argv) > 3: Path(sys.argv[3]).write_text(json.dumps(rows), encoding="utf-8")
