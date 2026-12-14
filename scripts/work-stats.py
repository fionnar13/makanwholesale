#!/usr/bin/env python3
"""Work statistics from git log - Tehran timezone."""
import subprocess
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

TZ = ZoneInfo("Asia/Tehran")
out = subprocess.check_output(
    ["git", "log", "--format=%ct|%h|%s"], cwd="/home/z/my-project", text=True
)
rows = []
for line in out.strip().splitlines():
    ts, h, subj = line.split("|", 2)
    rows.append((datetime.fromtimestamp(int(ts), TZ), h, subj))

rows.sort(key=lambda r: r[0])
days = {}
for dt, h, s in rows:
    d = dt.strftime("%Y-%m-%d")
    days.setdefault(d, []).append(dt)

print(f"total commits: {len(rows)}")
print(f"active days: {len(days)}")
first, last = rows[0][0], rows[-1][0]
print(f"first commit: {first:%Y-%m-%d %H:%M} ({first.strftime('%A')})")
print(f"last commit:  {last:%Y-%m-%d %H:%M} ({last.strftime('%A')})")
span_days = (last.date() - first.date()).days + 1
print(f"calendar span: {span_days} days, idle days: {span_days - len(days)}")
print("---- per day (Tehran) ----")
total_span_min = 0
for d in sorted(days):
    times = days[d]
    span = (times[-1] - times[0]).total_seconds() / 3600
    total_span_min += times[-1].timestamp() - times[0].timestamp()
    wd = times[0].strftime("%a")
    t0 = times[0].strftime("%H:%M")
    t1 = times[-1].strftime("%H:%M")
    print(f"{d} ({wd}) | commits:{len(times):2d} | {t0}-{t1} | span {span:4.1f}h")
print(f"sum of daily spans: {total_span_min/3600:.1f}h")
idle = []
cur = first.date()
while cur <= last.date():
    if cur.strftime("%Y-%m-%d") not in days:
        idle.append(cur.strftime("%Y-%m-%d (%a)"))
    cur += timedelta(days=1)
print("idle days:", ", ".join(idle) if idle else "none")
