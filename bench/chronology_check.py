"""Check evidence resolution against the independently written chronology.cjs generator."""
import json, subprocess, sys
from pathlib import Path
ROOT = Path(__file__).parent.parent; sys.path.insert(0, str(ROOT))
import pipeline
N = 20000
js = f"const g=require('./chronology.cjs');for(let i=0;i<{N};i++)console.log(JSON.stringify(g(i)))"
bad = 0
for line in subprocess.run(["node", "-e", js], cwd=ROOT, capture_output=True, text=True, check=True).stdout.splitlines():
    c = json.loads(line)
    recs = [dict(id="scope", role="other", sites=["east", "west"], replaces=[], cites=[], readings=[], failed=False)]
    for e in c["events"]:
        if e["available"] > c["asOf"]: continue
        ok = e["days"] == 30
        recs.append(dict(id=e["id"], role="repeat" if e["kind"] == "report" else "measurement", sites=[], replaces=[e["supersedes"]] if e["supersedes"] else [], cites=[], failed=False,
            readings=[dict(site=e["site"], kind="use" if e["unit"] == "L" else "output", period=int(e["period"][1]) if ok else None, relation="exact", value=str(e["value"]), unit=e["unit"], quote="")]))
    ev = pipeline.resolve(recs)["evidence"]
    got = {f"{s}{p}": (lambda v: None if v is None else float(v))(ev.known(s, "use", p)) for s in ("east", "west") for p in (1, 2)}
    bad += got != c["expected"]
print(N, "streams,", bad, "mismatches")
