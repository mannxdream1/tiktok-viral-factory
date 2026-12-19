"""Analytics: aggregate manually-entered stats (output/state/stats.csv) into an AnalyticsReport."""
from __future__ import annotations

import csv
from collections import defaultdict
from pathlib import Path

from config.settings import get_settings
from models.schemas import AnalyticsReport, HookFormula

COLUMNS = ["video_id", "hook_formula", "posted_at", "views", "likes", "comments", "shares",
           "completion_rate", "commission_idr"]


def stats_file() -> Path:
    p = get_settings().output_path / "state" / "stats.csv"
    p.parent.mkdir(parents=True, exist_ok=True)
    if not p.exists():
        p.write_text(",".join(COLUMNS) + "\n")
    return p


def run() -> AnalyticsReport:
    from tools.tracking import load_month_costs
    rows = list(csv.DictReader(stats_file().open()))
    rep = AnalyticsReport(total_spend_usd=load_month_costs().total_cost_usd)
    if not rows:
        rep.improvement_suggestions = [f"No stats yet. Add one row per posted video to {stats_file()}"]
        return rep
    by_hook: dict[str, list[float]] = defaultdict(list)
    by_hour: dict[str, list[float]] = defaultdict(list)
    comp = []
    for r in rows:
        v = int(float(r.get("views") or 0))
        rep.total_views += v
        rep.total_likes += int(float(r.get("likes") or 0))
        rep.total_comments += int(float(r.get("comments") or 0))
        rep.total_shares += int(float(r.get("shares") or 0))
        rep.total_commission_earned += float(r.get("commission_idr") or 0)
        if r.get("completion_rate"):
            comp.append(float(r["completion_rate"]))
        by_hook[r.get("hook_formula", "")].append(v)
        hour = (r.get("posted_at") or "")[11:13]
        if hour:
            by_hour[hour + ":00"].append(v)
    rep.completion_rate = sum(comp) / len(comp) if comp else 0.0
    avg = {k: sum(v) / len(v) for k, v in by_hook.items() if k}
    if avg:
        best = max(avg, key=avg.get)
        try:
            rep.best_performing_hook = HookFormula(best)
        except ValueError:
            pass
        rep.improvement_suggestions.append(f"Hook '{best}' averages {avg[best]:,.0f} views - use it more.")
    if by_hour:
        rep.best_posting_time = max(by_hour, key=lambda k: sum(by_hour[k]) / len(by_hour[k]))
    if len(rows) < 10:
        rep.improvement_suggestions.append("Fewer than 10 videos logged - treat these patterns as weak signals.")
    return rep


def feedback_text() -> str:
    rep = run()
    if not rep.total_views:
        return ""
    return (f"Best hook so far: {rep.best_performing_hook.value if rep.best_performing_hook else 'n/a'}; "
            f"best posting time: {rep.best_posting_time or 'n/a'}; avg completion {rep.completion_rate:.0%}.")
