"""Check core.mjs against direct enumeration with exact rational arithmetic."""

import json
import random
import subprocess
from bisect import bisect_left
from collections import Counter
from copy import deepcopy
from fractions import Fraction
from itertools import combinations
from pathlib import Path

SEED = 193058
RANDOM_CASES = 720


def case(a, b, k=2, m=1):
    rows = [[f"R{i}", u, v] for i, (u, v) in enumerate(zip(a, b, strict=True))]
    return {"rows": rows, "classes": k, "minimum": m}


def inputs():
    yield case(range(5), [1, 2, 3, 4, 0])  # tied optimum, forced and optional changes
    yield case([0, 0, 0], [0, 0, 0])
    yield case([0, 0, 1, 1], [1, 0, 1, 0], m=2)
    yield case([0, 0, 0, 1], [1, 2, 2, 2], m=2)
    yield case([0, 1, 2, 3], [3, 2, 1, 0], k=3)
    yield case(range(8), reversed(range(8)), k=8)
    yield case([-1000000, -1, 0, 1, 999999], [1000000, 0, 0, -1, -999999])
    rng = random.Random(SEED)
    for i in range(RANDOM_CASES):
        d = rng.randint(3, 10)
        values = rng.sample(range(-1000000, 1000001) if i % 4 else range(-5, 5), d)
        if i % 2:
            # Both snapshots contain each value, ensuring feasible alternatives to test.
            k = rng.randint(2, min(d, 8))
            m = rng.randint(1, 2)
            a = values * m + rng.choices(values, k=rng.randrange(5))
            b = values * m + rng.choices(values, k=len(a) - m * d)
            rng.shuffle(a)
            rng.shuffle(b)
        else:
            n = rng.randint(2, 14)
            k, m = rng.randint(2, min(d, 5)), rng.randint(1, 3)
            a, b = rng.choices(values, k=n), rng.choices(values, k=n)
        yield case(a, b, k, m)


def enumerate_plans(x):
    pairs = [row[1:] for row in x["rows"]]
    support = sorted({v for pair in pairs for v in pair})
    for cuts in combinations(support[:-1], x["classes"] - 1):
        buckets = [([], []) for _ in range(x["classes"])]
        changes = []
        for a, b in pairs:
            left, right = bisect_left(cuts, a), bisect_left(cuts, b)
            buckets[left][0].append(a)
            buckets[right][1].append(b)
            changes.append(left != right)
        if any(len(panel) < x["minimum"] for bucket in buckets for panel in bucket):
            continue
        # Score the actual observations, independent of any prefix-sum formula.
        cost = Fraction(0)
        for before, after in buckets:
            pooled = before + after
            mean = Fraction(sum(pooled), len(pooled))
            cost += sum((v - mean) ** 2 for v in pooled)
        yield cuts, (cost, changes)


def ratio(cost):
    return f"{cost.numerator}/{cost.denominator}"


def check(x, result, plans, stats):
    def witness(plan, target):
        cuts = plan["cuts"]
        if not isinstance(cuts, list) or any(type(v) is not int for v in cuts):
            raise AssertionError(f"invalid cuts {cuts}")
        cost, flags = plans[tuple(cuts)]
        if cost != target or plan["cost"] != ratio(cost):
            raise AssertionError(f"expected {ratio(target)}, got {plan} with cost {cost}")
        return flags

    best, alts = result["best"], result["alternatives"]
    if not plans:
        if best is not None or alts != []:
            raise AssertionError("infeasible case has a solution")
        stats["infeasible"] += 1
        return
    stats["feasible"] += 1
    optimum = min(cost for cost, _ in plans.values())
    stats["tied"] += sum(cost == optimum for cost, _ in plans.values()) > 1
    stats["zero"] += optimum == 0
    flags = witness(best, optimum)
    if not isinstance(alts, list) or len(alts) != len(flags):
        raise AssertionError("wrong alternatives length")
    for i, alt in enumerate(alts):
        target = min((c for c, other in plans.values() if other[i] != flags[i]), default=None)
        if target is None:
            if alt is not None:
                raise AssertionError(f"row {i} cannot flip")
            stats["forced"] += 1
        else:
            if witness(alt, target)[i] == flags[i]:
                raise AssertionError(f"row {i} did not flip")
            stats["witnesses"] += 1
            stats["free_flips"] += target == optimum


def corruptions(x, original):
    # In the first fixture, cutting at 0 or 3 costs more than cutting at 1 or 2.
    plans = dict(enumerate_plans(x))
    cut = original["best"]["cuts"][0]
    worse = {"cuts": [0], "cost": ratio(plans[(0,)][0])}
    edits = [
        (["best"], None),
        (["best"], worse),
        (["best", "cost"], "0/1"),
        (["best", "cost"], "10/2"),
        (["best", "cuts"], []),
        (["best", "cuts"], [4]),
        (["best", "cuts"], [-1]),
        (["best", "cuts"], [1, 2]),
        (["alternatives"], []),
        (["alternatives"], original["alternatives"][:-1]),
        (["alternatives"], original["alternatives"] + [None]),
        (["alternatives", cut], None),
        (["alternatives", cut], original["best"]),
        (["alternatives", cut], worse),  # flips the row but is suboptimal
        (["alternatives", cut, "cost"], "0/1"),
        (["alternatives", cut, "cuts"], [4]),
        (["alternatives", 4], original["best"]),
    ]
    for path, value in edits:
        result = deepcopy(original)
        parent = result
        for key in path[:-1]:
            parent = parent[key]
        if parent[path[-1]] == value:
            raise AssertionError(f"unchanged mutation at {path}")
        parent[path[-1]] = value
        yield result
    missing = deepcopy(original)
    del missing["alternatives"]
    yield missing


def node(script, data):
    js = """
        import {readFileSync} from 'node:fs';
        import {solve, verify} from './core.mjs';
        const batch = JSON.parse(readFileSync(0, 'utf8'));
    """
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", js + script],
        cwd=Path(__file__).resolve().parent, text=True, input=json.dumps(data),
        stdout=subprocess.PIPE, check=True,
    )
    return json.loads(proc.stdout)


def main():
    cases = list(inputs())
    results = node("""
        console.log(JSON.stringify(batch.map(x => {
            const r = solve(x);
            verify(x, structuredClone(r));
            return r;
        })));
    """, cases)
    stats = Counter(seed=SEED, cases=len(cases), random=RANDOM_CASES)
    for i, (x, result) in enumerate(zip(cases, results, strict=True)):
        try:
            check(x, result, dict(enumerate_plans(x)), stats)
        except Exception as error:
            raise AssertionError(f"case {i}: {x}, result {result}") from error
    bad = list(corruptions(cases[0], results[0]))
    accepted = node("""
        const [x, bad] = batch;
        const accepted = [];
        bad.forEach((r, i) => {
            try { verify(x, r); accepted.push(i); } catch {}
        });
        console.log(JSON.stringify(accepted));
    """, [cases[0], bad])
    if accepted:
        raise AssertionError(f"accepted mutations {accepted}")
    stats["rejected"] = len(bad)
    print(json.dumps(stats, sort_keys=True, separators=(",", ":")))


if __name__ == "__main__":
    main()
