"""Join step26 events.jsonl to independent observe-step27.sql windows.

Usage: python3 ops/latency/step27.py events.jsonl observations.jsonl
One JSON object per window. Never infer absence of locks for an unsampled move.
"""
import json
import math
import sys
from collections import Counter


def stats(values):
    xs = sorted(v for v in values if v is not None)
    if not xs:
        return {"n": 0}
    return {"n": len(xs), "median": xs[(len(xs)-1)//2],
            "p95": xs[math.ceil(0.95*len(xs))-1], "max": xs[-1]}


def correlate(events, windows):
    events = sorted((e for e in events if 'step' in e), key=lambda e: e['step'])
    windows = sorted(windows, key=lambda w: w['start'])
    if not windows or not events:
        raise ValueError('Missing data')
    ticks = [s for w in windows for s in w['moves']]
    counters = sorted(c for w in windows for c in w['counters'])
    # Differences are usable only when exactly one invocation completed,
    # its start was covered, and the counter interval excludes adjacent steps.
    deltas = []
    for a, b in zip(counters, counters[1:]):
        if b[1] == a[1]+1 and b[2] >= a[2] and b[3] >= a[3] and b[4] >= a[4]:
            deltas.append((a[0], b[0], round(b[2]-a[2], 3), b[3]-a[3], b[4]-a[4]))
    rows = []
    for i, e in enumerate(events):
        if e['warmup']:
            continue
        tx = e.get('transactionMs')
        if tx is None:
            raise ValueError('Need a server transaction timestamp for each move')
        start = events[i-1].get('transactionMs') if i else None
        end = events[i+1].get('transactionMs') if i+1<len(events) else None
        # The browser truncates timestamps and SQL rounds. The nearest millisecond
        # can differ by one. Do not mix multiple backends into a single observation.
        hits = [s for s in ticks if s[1] is not None and abs(s[1]-tx)<=1]
        if len(set(s[2] for s in hits))>1:
            hits = []
        matches = [d for d in deltas if (start is None or d[0]>start)
                   and (end is None or d[1]<end) and tx <= d[1] and d[0] <= tx+e['requestMs']
                   and (e['dbToCueMs'] is None or d[1] >= tx+e['dbToCueMs']-2)]
        d = matches[0] if len(matches)==1 else None
        rows.append(dict(step=e['step'],last=e['lastMs'],db=e['dbToCueMs'],
                         sql=d[2] if d else None,reads=d[3] if d else None,temp=d[4] if d else None,
                         session=hits[0][2] if hits else None,
                         age=hits[0][3] if hits else None,
                         peak=max((s[7] for s in hits),default=None),
                         blocked=any(s[6] for s in hits),
                         waits=Counter((s[4] or 'no_wait_reported') for s in hits)))
    def describe(group):
        waits=sum((x['waits'] for x in group),Counter())
        return dict(n=len(group),sampled=sum(bool(x['waits']) for x in group),
                    blocked=sum(x['blocked'] for x in group),waits=dict(waits),
                    **{k:stats(x[k] for x in group) for k in ('last','db','sql','peak','age','reads','temp')})
    return dict(all=describe(rows),late=describe([x for x in rows if x['last'] is not None and x['last']>300]),
                within=describe([x for x in rows if x['last'] is not None and x['last']<=300]),
                sessions=len({x['session'] for x in rows if x['session']}),
                samples=sum(w['samples'] for w in windows),maxGapMs=max(w['gap'] for w in windows),
                betweenWindowsMs=stats(b['start']-a['end'] for a,b in zip(windows,windows[1:])),
                slowest=[{k:v for k,v in x.items() if k!='session'}
                         for x in sorted(rows,key=lambda x:-(x['last'] or 0))[:5]])


if __name__ == '__main__':
    with open(sys.argv[1]) as events, open(sys.argv[2]) as windows:
        print(json.dumps(correlate(map(json.loads,events),map(json.loads,windows)),indent=2))
