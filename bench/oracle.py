"""Brute-force reference answers. Shares no code with kernel.py.

Evaluates the claim pointwise in many concrete worlds. Ratios vary continuously with the
readings inside one branch, so seeing values on both sides of a band also proves it is crossed.
"""
import itertools, random
from fractions import Fraction as Q


def point(claim, sites, world):
    """World maps (site, kind, period) to a number. Returns signed distance classes per scope."""
    out = []
    for group in ([[s] for s in sites] if claim["scope"] == "each" else [sites] if claim["scope"] == "all" else [[claim["scope"]]]):
        def amount(period):
            use = sum(world[s, "use", period] for s in group) if claim["metric"] != "output" else 0
            made = sum(world[s, "output", period] for s in group) if claim["metric"] != "use" else 0
            return (Q(use) / Q(made)) if claim["metric"] == "ratio" else Q(use if claim["metric"] == "use" else made)
        before, after = amount(1), amount(2)
        pct = (after - before) * 100 / before
        out.append(where(claim, pct))
    return out


def where(claim, pct):
    """'yes', or 'below' / 'above' the accepted band of percentage changes."""
    op, d = claim["op"], claim["direction"]
    if d == "flat":
        return "yes" if pct == 0 else "below" if pct < 0 else "above"
    size = -pct if d == "down" else pct
    flip = {"yes": "yes", "below": "above", "above": "below"} if d == "down" else {k: k for k in ("yes", "below", "above")}
    if op == "direction":
        r = "yes" if size > 0 else "below"
    else:
        p = Q(str(claim["percent"]))
        tol = Q(1, 2) if "." not in str(claim["percent"]) else Q(1, 20)
        if op == "eq": r = "below" if size < p - tol else "above" if size > p + tol else "yes"
        elif op == "exact": r = "below" if size < p else "above" if size > p else "yes"
        elif op == "gte": r = "yes" if size >= p else "below"
        elif op == "gt": r = "yes" if size > p else "below"
        elif op == "lte": r = "below" if size <= 0 else "yes" if size <= p else "above"
        elif op == "lt": r = "below" if size <= 0 else "yes" if size < p else "above"
    return flip[r]


def answer(claim, sites, options, rng, tries=1200):
    """options maps every relevant cell to a list of (lo, hi or None)."""
    group = sites if claim["scope"] in ("all", "each") else [claim["scope"]]
    kinds = {"use": ["use"], "output": ["output"], "ratio": ["use", "output"]}[claim["metric"]]
    cells = [(s, k, p) for s in group for k in kinds for p in (1, 2)]
    big = max([hi or lo for c in cells for lo, hi in options[c]] + [1000])
    parts, seen = len(group) if claim["scope"] == "each" else 1, set()
    branches = list(itertools.product(*[options[c] for c in cells]))
    per_branch = [set() for _ in branches]
    fixed = all(lo == hi for b in branches for lo, hi in b)
    for b, branch in enumerate(branches):
        for t in range(1 if fixed else max(60, tries // len(branches))):
            world = {}
            for c, (lo, hi) in zip(cells, branch):
                low = lo if lo or hi == 0 or claim["metric"] != "ratio" or c[1] == "use" else Q(1, 1000)
                top = hi if hi is not None else big * 10 ** rng.choice([0, 1, 3, 6])
                x = rng.random()
                world[c] = Q(low) if x < .2 else Q(low) + (Q(top) - Q(low)) / 10 ** 9 if x < .35 else Q(top) if x < .6 else Q(low) + (Q(top) - Q(low)) * Q(rng.randrange(1001), 1000)
            try:
                per_branch[b].add(tuple(point(claim, sites, world)))
            except ZeroDivisionError:  # no percentage exists from a zero baseline
                continue
    verdicts = []
    for i in range(parts):
        marks = set()
        for s in per_branch:
            m = {x[i] for x in s}
            marks |= m | ({"yes"} if {"below", "above"} <= m else set())
        verdicts.append("supported" if marks == {"yes"} else "unknown" if "yes" in marks else "contradicted")
    return "contradicted" if "contradicted" in verdicts else "unknown" if "unknown" in verdicts else "supported"
