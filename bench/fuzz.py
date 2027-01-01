"""Differential test: kernel against the brute-force oracle on random symbolic worlds."""
import collections, os, random, sys
from pathlib import Path
sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parent.parent)]
import oracle
from kernel import Evidence, decide, witnesses

def shard(job):
    seed, n = job
    rng, tally, bad, wit = random.Random(seed), collections.Counter(), [], [0, 0]
    for i in range(n):
        sites = ["A", "B", "C", "D"][:rng.randint(1, 4)]
        ev, options = Evidence(sites), {}
        for c in [(s, k, p) for s in sites for k in ("use", "output") for p in (1, 2)]:
            v = rng.randrange(1, 60) * 100
            kind = rng.choices(["exact", "missing", "range", "conflict", "cap", "floor"], [12, 2, 1, 1, 1, 1])[0]
            o = {"exact": [(v, v)], "missing": [(0, None)], "range": [(v, v + rng.randrange(1, 30) * 100)],
                 "conflict": [(v, v), (v + 300, v + 300)], "cap": [(0, v)], "floor": [(v, None)]}[kind]
            options[c] = o
            for lo, hi in o: ev.put(*c, lo, float("inf") if hi is None else hi)
        d = rng.choice(["up", "down", "down", "flat"])
        op = "direction" if d == "flat" else rng.choice(["direction", "eq", "gte", "lte", "gt", "lt", "exact"])
        claim = dict(scope=rng.choice(["all", "all", "each", sites[0]]), metric=rng.choice(["use", "output", "ratio"]),
                     op=op, direction=d, percent=None if op == "direction" else str(rng.choice([5, 10, 20, 25, 40, 60])))
        mine, ref = decide(claim, ev)["status"], oracle.answer(claim, sites, options, rng)
        tally[ref] += 1
        if mine != ref: bad.append((mine, ref, claim, options))
        if ref == "unknown" and i % 10 == 0:
            wit[1] += 1; wit[0] += witnesses(claim, ev) is not None
    return tally, bad, wit


def main(n=20000):
    from concurrent.futures import ProcessPoolExecutor
    shards = max(1, (os.cpu_count() or 2) - 2)
    jobs = [(100 + i, n // (shards * 4) + 1) for i in range(shards * 4)]
    tally, bad, wit = collections.Counter(), [], [0, 0]
    with ProcessPoolExecutor(shards) as pool:
        for t, b, w in pool.map(shard, jobs):
            tally += t; bad += b; wit = [wit[0] + w[0], wit[1] + w[1]]
    print(sum(tally.values()), dict(tally), "disagreements", len(bad), collections.Counter(b[:2] for b in bad), "witness pairs", wit)
    for b in bad[:4]: print(b)
    return bad
if __name__ == "__main__": main(int(sys.argv[1]) if len(sys.argv) > 1 else 20000)
