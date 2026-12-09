"""Aggregate only timing and counts, without account identifiers."""
import json
import math
import sys
from collections import Counter

with open(sys.argv[1], encoding="utf-8") as source:
    rows = [r for line in source if "i" in (r := json.loads(line))]


def percentiles(values):
    ordered = sorted(values)
    return [ordered[math.ceil(q * len(ordered)) - 1] for q in (.5, .95, .99, 1)] if ordered else []


print("Observed events", len(rows))
print("Missing frames", sum(t is None for r in rows for t in r["timesForEvent"]))
print("Paths", dict(Counter(d["source"] for r in rows for d in r["delivery"] if d)))
for kind in ["dice", "move", "loss", "turn"]:
    group = [r for r in rows if r["kind"] == kind and not r["fault"] and None not in r["timesForEvent"]]
    measured = [r["delivery"] for r in group if all(d["serverToFrame"] is not None for d in r["delivery"])]
    print(kind, "complete", len(group), "clock estimates", len(measured),
          "before dispatch", percentiles([max(d["ms"] - d["serverToFrame"] for d in ds) for ds in measured]),
          "after dispatch", percentiles([max(d["serverToFrame"] for d in ds) for ds in measured]))
for r in rows:
    if r["fault"]:
        print("fault", r["i"], r["fault"], r["timesForEvent"])
