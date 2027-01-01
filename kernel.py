"""Exact verdicts over every world consistent with the evidence. No model, no I/O.

A claim about a change is a set R of allowed ratios new/old. Incomplete evidence is a
set of possible values per meter reading. The ratio is continuous and monotone in each
reading, so its possible values form an interval computed from corner values:
  range inside R -> supported | range disjoint from R -> contradicted | else unknown.
For independent non-negative readings this is exact, not a heuristic (see README).
"""
from fractions import Fraction as F
from itertools import product

INF = float("inf")
METRICS = ("use", "output", "ratio")


def frac(x):
    return x if x == INF else F(str(x))


class Evidence:
    """cells[(site, kind, period)] = list of alternative (lo, hi). kind: use | output."""

    def __init__(self, sites):
        self.sites, self.cells = list(sites), {}

    def put(self, site, kind, period, lo, hi=None):
        lo, hi = frac(lo), frac(lo if hi is None else hi)
        if lo < 0 or hi < lo:
            raise ValueError("bad reading")
        options = self.cells.setdefault((site, kind, period), [])
        if (lo, hi) not in options:
            options.append((lo, hi))

    def narrow(self, site, kind, period, lo, hi):
        """Intersect with a bound. A bound the readings violate is ignored by the caller."""
        lo, hi = frac(lo), frac(hi)
        kept = [(max(lo, a), min(hi, b)) for a, b in self.get(site, kind, period)]
        kept = [x for x in kept if x[0] <= x[1]]
        if kept:
            self.cells[(site, kind, period)] = kept
        return bool(kept)

    def get(self, site, kind, period):
        return self.cells.get((site, kind, period)) or [(F(0), INF)]

    def known(self, *cell):
        options = self.get(*cell)
        return options[0][0] if len(options) == 1 and options[0][0] == options[0][1] else None


def allowed(claim):
    """(lo, lo_closed, hi, hi_closed) of permitted new/old."""
    op, way = claim["op"], claim["direction"]
    if way == "flat":
        return F(1), True, F(1), True
    down = way == "down"
    if op == "direction":
        return (F(0), True, F(1), False) if down else (F(1), False, INF, False)
    text = str(claim["percent"])
    p = F(text) / 100
    edge = 1 - p if down else 1 + p
    if op == "exact":
        return edge, True, edge, True
    if op == "eq":  # a bare percentage is read at its stated precision
        digits = len(text.split(".")[1].rstrip("0")) if "." in text else 0
        half = F(1, 2) / (100 * 10 ** digits)
        return max(F(0), edge - half), True, edge + half, True
    if op in ("gte", "gt"):
        return (F(0), True, edge, op == "gte") if down else (edge, op == "gte", INF, False)
    if op in ("lte", "lt"):
        return (edge, op == "lte", F(1), False) if down else (F(1), False, edge, op == "lte")
    raise ValueError("bad operator")


def cells_for(ev, scope, metric):
    sites = ev.sites if scope in ("all", "each") else [scope]
    kinds = {"use": ("use",), "output": ("output",), "ratio": ("use", "output")}[metric]
    return [(s, k, p) for s in sites for k in kinds for p in (1, 2)]


def _sum(box, kind, period):
    lo = hi = F(0)
    for (_, k, p), (a, b) in box.items():
        if k == kind and p == period:
            lo, hi = lo + a, INF if INF in (hi, b) else hi + b
    return lo, hi


def span(box, metric):
    """Possible new/old as (lo, lo_closed, hi, hi_closed), or None when always undefined."""
    if metric == "ratio":
        up, down = [_sum(box, "use", 2), _sum(box, "output", 1)], [_sum(box, "use", 1), _sum(box, "output", 2)]
    else:
        up, down = [_sum(box, metric, 2)], [_sum(box, metric, 1)]
    if any(hi == 0 for _, hi in down) or (metric == "ratio" and up[1][1] == 0):
        return None
    lo = hi = F(1)
    lo_ok = hi_ok = True
    for a, b in up:
        lo *= a
        if b == INF or hi == INF:
            hi, hi_ok = INF, False
        else:
            hi *= b
    for a, b in down:
        if b == INF:
            lo, lo_ok = F(0), False
        else:
            lo /= b
        if a == 0 or hi == INF:
            hi, hi_ok = INF, False
        else:
            hi /= a
    if up[0][0] == 0:  # a zero new reading reaches ratio 0 exactly
        lo, lo_ok = F(0), True
    elif metric == "ratio" and up[1][0] == 0:
        lo, lo_ok = F(0), False
    if up[0][1] == 0:
        return F(0), True, F(0), True
    return lo, lo_ok, hi, hi_ok


def _inside(r, R):
    low = r[0] > R[0] or (r[0] == R[0] and (R[1] or not r[1]))
    high = r[2] < R[2] or (r[2] == R[2] and (R[3] or not r[3]))
    return low and high


def _disjoint(r, R):
    left = r[2] < R[0] or (r[2] == R[0] and not (r[3] and R[1]))
    right = r[0] > R[2] or (r[0] == R[2] and not (r[1] and R[3]))
    return left or right


def _one(ev, scope, metric, R):
    cells = cells_for(ev, scope, metric)
    seen, spans = set(), []
    for choice in product(*(ev.get(*c) for c in cells)):
        r = span(dict(zip(cells, choice)), metric)
        spans.append(r)
        seen.add("unknown" if r is None else "supported" if _inside(r, R) else "contradicted" if _disjoint(r, R) else "unknown")
    return (seen.pop() if len(seen) == 1 else "unknown"), spans


def measure(ev, scope, metric):
    """Exact change when the relevant evidence pins it down, else None."""
    cells = cells_for(ev, scope, metric)
    values = {c: ev.known(*c) for c in cells}
    if None in values.values():
        return None
    total = lambda k, p: sum(v for c, v in values.items() if c[1] == k and c[2] == p)
    if metric == "ratio":
        if not total("output", 1) or not total("output", 2):
            return None
        old, new = total("use", 1) / total("output", 1), total("use", 2) / total("output", 2)
    else:
        old, new = total(metric, 1), total(metric, 2)
    return dict(scope=scope, metric=metric, old=old, new=new, change=(new - old) / old * 100 if old else None)


def decide(claim, ev):
    R = allowed(claim)
    scopes = ev.sites if claim["scope"] == "each" else [claim["scope"]]
    parts = {s: _one(ev, s, claim["metric"], R) for s in scopes}
    verdicts = [v for v, _ in parts.values()]
    status = "contradicted" if "contradicted" in verdicts else "unknown" if "unknown" in verdicts else "supported"
    open_cells = [] if status != "unknown" else [
        c for s in scopes if parts[s][0] == "unknown" for c in cells_for(ev, s, claim["metric"]) if ev.known(*c) is None]
    return dict(status=status, spans={s: sp for s, (_, sp) in parts.items()}, missing=open_cells)


def holds(claim, ev):
    return decide(claim, ev)["status"]


def witnesses(claim, ev):
    """Two hypothetical completions with opposite answers, or None if already decided."""
    result = decide(claim, ev)
    if result["status"] != "unknown" or not result["missing"]:
        return None
    gaps = result["missing"]
    found = {}

    def scale(cell):
        peers = [ev.known(s, cell[1], p) for s in ev.sites for p in (1, 2)]
        peers = [p for p in peers if p]
        return max(peers) if peers else F(1000)

    def attempt(values):
        trial = Evidence(ev.sites)
        trial.cells = {**ev.cells, **{c: [(v, v)] for c, v in values.items()}}
        status = decide(claim, trial)["status"]
        if status != "unknown":
            found.setdefault(status, values)

    def choices(cell):
        out = []
        for lo, hi in ev.get(*cell):
            top = hi if hi != INF else max(3 * scale(cell), 3 * lo)
            out += [lo + (top - lo) * F(i, 12) for i in range(13)] if top > lo else [lo]
        return [v for v in dict.fromkeys(F(round(v)) if ev.get(*cell)[0][0] != ev.get(*cell)[0][1] else v for v in out)
                if any(a <= v <= b for a, b in ev.get(*cell)) and v > 0] or [out[-1]]

    options = [sorted(choices(c), key=lambda v, c=c: abs(v - scale(c))) for c in gaps]  # plausible sizes first
    size = 1
    for o in options:
        size *= max(len(o), 1)
    grid = product(*options) if size <= 4000 else (tuple(o[(i * (7 + 2 * j)) % len(o)] for j, o in enumerate(options)) for i in range(2000))
    for combo in grid:
        attempt(dict(zip(gaps, combo)))
        if len(found) == 2:
            break
    if "supported" not in found and claim["scope"] != "each":  # exact figures: solve for one reading
        target = allowed(claim)
        aim = (target[0] + target[2]) / 2 if target[2] != INF else None
        for solved in [c for c in gaps if c[1] == "use" and c[2] == 2] if aim is not None else []:
            rest = [o[len(o) // 2] for c, o in zip(gaps, options) if c != solved]
            values = dict(zip([c for c in gaps if c != solved], rest))
            cells = {c: values.get(c, ev.known(*c)) for c in cells_for(ev, claim["scope"], claim["metric"])}
            tot = lambda k, p: sum((v or 0) for c, v in cells.items() if c[1] == k and c[2] == p)
            need = aim * tot("use", 1)
            if claim["metric"] == "ratio":
                need *= tot("output", 2) / tot("output", 1)
            values[solved] = need - tot("use", 2)
            if values[solved] >= 0 and any(a <= values[solved] <= b for a, b in ev.get(*solved)):
                attempt(values)
    if len(found) == 2:  # prefer a contrast that keeps every first-period figure the same
        base = {c: v for c, v in found["supported"].items() if c[2] == 1}
        later = [c for c in gaps if c[2] == 2]
        for combo in list(product(*(options[gaps.index(c)] for c in later)))[:3000] if base and later else []:
            keep = found.pop("contradicted")
            attempt({**base, **dict(zip(later, combo))})
            if "contradicted" in found:
                break
            found["contradicted"] = keep
    return found if len(found) == 2 else None


def trace_number(claim, ev):
    """Which scope and measure does the headline's percentage actually describe?"""
    if claim.get("percent") is None:
        return []
    hits = []
    for scope in [*ev.sites, "all"]:
        for metric in METRICS:
            if (scope, metric) != (claim["scope"], claim["metric"]):
                m = measure(ev, scope, metric)
                if m and m["change"] is not None and decide({**claim, "op": "eq", "scope": scope, "metric": metric}, ev)["status"] == "supported":
                    hits.append(m)
    return hits
