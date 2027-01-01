"""Evaluate methods on a QuietShift split. Usage: run.py SPLIT METHOD[,METHOD] MODEL [LIMIT [EVERY_NTH]]

vote    count documents that agree with the headline (majority of stances)
direct  all documents, label only
cot     all documents, step-by-step reasoning, then the label
pot     the model writes a Python program over the documents, which is executed
ours    typed reading, exact kernel
Every method sees the same documents and the same label definitions.
"""
import ast, collections, json, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
HERE = Path(__file__).parent
sys.path[:0] = [str(HERE.parent)]
import llm, pipeline
CACHE = HERE / "cache"
LABELS = ("supported", "contradicted", "unknown")
RULES = """Compare period 1 (earlier) with period 2 (later), using only the documents.
supported: the headline is true in every situation consistent with the original records.
contradicted: the headline is false in every situation consistent with the original records, even if some records are missing.
unknown: some situations consistent with the records make it true and others make it false.
Conventions: only original measurements count as records. A document that repeats another's figure adds nothing. A figure that an explicit correction replaces is void. If two original records disagree and neither replaces the other, either may be right. Unreported quantities can be any non-negative amount within any certified limits. A plain percentage is read to its stated precision (40% covers 39.5% to 40.5%). "Up to" or "at most" p% still asserts a change in that direction. For the organisation as a whole, add up its sites. Per-unit rates for the whole are total use divided by total output."""


def packet(c):
    return "\n\n".join(f"[{d['id']}] ({d['role'].split(' (')[0]})\n{d['text']}" for d in c["docs"])


def label(text):
    try:
        v = str(llm.loads(text).get("verdict", "")).lower()
    except (ValueError, AttributeError):
        found = [w for w in LABELS if w in text.lower()[-200:]]
        v = found[0] if len(found) == 1 else ""
    return v if v in LABELS else "invalid"


def direct(c, k, model):
    t, _ = llm.chat(model, f"{RULES}\n\nDOCUMENTS\n{packet(c)}\n\nHEADLINE: {k['headline']}\n\nReturn only JSON {{\"verdict\":\"supported|contradicted|unknown\"}}.", as_json=True, max_tokens=6000, cache=CACHE, expect=60)
    return label(t)


def cot(c, k, model):
    t, _ = llm.chat(model, f"{RULES}\n\nDOCUMENTS\n{packet(c)}\n\nHEADLINE: {k['headline']}\n\nThink step by step: what exactly the headline claims, which records are original and current, the arithmetic, and whether missing values could change the answer. Then finish with a line containing only JSON {{\"verdict\":\"supported|contradicted|unknown\"}}.", max_tokens=8000, cache=CACHE)
    tail = t[t.rfind("{"):] if "{" in t else t
    return label(tail)


def vote(c, k, model):
    t, _ = llm.chat(model, f"DOCUMENTS\n{packet(c)}\n\nHEADLINE: {k['headline']}\n\nFor each document say whether its text agrees with the headline, disagrees, or is neutral. Return only JSON {{\"stances\":{{\"D1\":\"agree|disagree|neutral\"}}}}.", as_json=True, max_tokens=6000, cache=CACHE)
    try:
        n = collections.Counter(llm.loads(t)["stances"].values())
    except (ValueError, KeyError, AttributeError):
        return "invalid"
    return "supported" if n["agree"] > n["disagree"] else "contradicted" if n["disagree"] > n["agree"] else "unknown"


SAFE = {"abs", "min", "max", "sum", "len", "range", "round", "print", "all", "any", "list", "dict", "set", "tuple", "sorted", "float", "int", "str", "zip", "enumerate", "bool", "isinstance", "map", "filter", "itertools", "product", "math", "inf", "Fraction"}


def execute(code):
    """Run model-written arithmetic: imports from a short list of pure modules only, no private attributes, separate process."""
    tree = ast.parse(code)
    pure = {"math", "itertools", "fractions", "decimal", "functools", "collections", "typing", "operator", "dataclasses", "enum", "statistics", "__future__"}
    for n in ast.walk(tree):
        if isinstance(n, ast.Import) and {a.name for a in n.names} - pure or isinstance(n, ast.ImportFrom) and n.module not in pure:
            raise ValueError("unsafe import")
        if isinstance(n, ast.Attribute) and n.attr.startswith("_") or isinstance(n, ast.Name) and (n.id.startswith("__") and n.id != "__name__" or n.id in ("open", "eval", "exec", "compile", "input", "getattr", "setattr", "globals", "locals", "vars", "breakpoint", "type", "object")):
            raise ValueError("unsafe")
    run = subprocess.run([sys.executable, "-I", "-c", code], capture_output=True, text=True, timeout=15, env={"SYSTEMROOT": "C:\\Windows"})
    words = run.stdout.lower().split()
    return words[-1].strip("'\".") if words and words[-1].strip("'\".") in LABELS else "invalid"


def pot(c, k, model):
    t, _ = llm.chat(model, f"{RULES}\n\nDOCUMENTS\n{packet(c)}\n\nHEADLINE: {k['headline']}\n\nWrite a self-contained Python program that encodes the relevant original readings, handles missing, bounded or conflicting values, does all arithmetic, and prints exactly one word as its last line: supported, contradicted or unknown. Only math, itertools and fractions are available. Return only one Python code block.", max_tokens=8000, cache=CACHE)
    code = t.split("```")[1].removeprefix("python") if "```" in t else t
    try:
        return execute(code)
    except (ValueError, SyntaxError, subprocess.TimeoutExpired):
        return "invalid"


def prepare(c, model, headline=""):
    docs = [dict(id=d["id"], title=d["role"].split(" (")[0], text=d["text"]) for d in c["docs"]]
    return pipeline.resolve(pipeline.on_topic(headline, [pipeline.read_document(d, model, CACHE) for d in docs])[0])


def ours(c, k, model):
    r = prepare(c, model, k["headline"])
    claim = pipeline.read_claim(k["headline"], r["sites"], model, CACHE)
    k["_claim"] = claim
    return pipeline.verify(claim, r)["status"]


METHODS = dict(vote=vote, direct=direct, cot=cot, pot=pot, ours=ours)


def score(rows):
    n = len(rows); acc = sum(r["pred"] == r["gold"] for r in rows) / n
    f = []
    for l in LABELS:
        tp = sum(r["pred"] == l == r["gold"] for r in rows)
        f.append(2 * tp / max(1, sum(r["pred"] == l for r in rows) + sum(r["gold"] == l for r in rows)))
    unsafe = [r for r in rows if r["gold"] != "supported"]
    packets = collections.defaultdict(list)
    for r in rows: packets[r["case"]].append(r["pred"] == r["gold"])
    return dict(n=n, accuracy=round(100 * acc, 1), macro_f1=round(100 * sum(f) / 3, 1),
                false_supported=round(100 * sum(r["pred"] == "supported" for r in unsafe) / len(unsafe), 1),
                whole_packet=round(100 * sum(map(all, packets.values())) / len(packets), 1), invalid=sum(r["pred"] == "invalid" for r in rows))


def main(split, method, model, limit=None, every=1):
    cases = [json.loads(l) for l in (HERE / f"quietshift-{split}.jsonl").read_text(encoding="utf-8").splitlines()][:limit][::every]
    def one(job):
        c, k = job
        try:
            pred = METHODS[method](c, k, model)
        except llm.LLMError as e:
            pred = "error:" + str(e)
        return dict(case=c["id"], pattern=c["pattern"], metric=k["claim"]["metric"], scope=k["claim"]["scope"], headline=k["headline"], claim=k["claim"], gold=k["gold"], pred=pred, read=k.get("_claim"))
    with ThreadPoolExecutor(80) as pool:
        if method == "ours":  # read each document once, then reuse it for every headline
            def warm(d):
                try: pipeline.read_document(d, model, CACHE)
                except llm.LLMError: pass
            list(pool.map(warm, [dict(id=d["id"], title=d["role"].split(" (")[0], text=d["text"]) for c in cases for d in c["docs"]]))
        rows = list(pool.map(one, [(c, k) for c in cases for k in c["claims"]]))
    errors = [r for r in rows if r["pred"].startswith("error")]
    s = score(rows); s["errors"] = len(errors)
    out = HERE / "results"; out.mkdir(exist_ok=True)
    (out / f"{split}-{method}-{model.replace('/', '-')}.json").write_text(json.dumps(dict(split=split, method=method, model=model, score=s, usage=llm.USAGE.get(model), rows=rows), ensure_ascii=False), encoding="utf-8")
    by = collections.defaultdict(list)
    for r in rows: by[r["pattern"]].append(r["pred"] == r["gold"])
    print(method, model, s, {p: round(100 * sum(v) / len(v)) for p, v in by.items()}, llm.USAGE, {r["pred"] for r in errors}, flush=True)


if __name__ == "__main__":
    for name in sys.argv[2].split(","):  # one process per account, so pacing is shared
        main(sys.argv[1], name, sys.argv[3], int(sys.argv[4]) if len(sys.argv) > 4 else None, int(sys.argv[5]) if len(sys.argv) > 5 else 1)
