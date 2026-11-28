"""Persistent dedup + cost tracking (JSON files under output/state/)."""
from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path

from config.settings import get_settings
from models.schemas import CostTracker, DeduplicationTracker


def _state_dir() -> Path:
    d = get_settings().output_path / "state"
    d.mkdir(parents=True, exist_ok=True)
    return d


def load_dedup() -> DeduplicationTracker:
    p = _state_dir() / "dedup.json"
    return DeduplicationTracker.model_validate_json(p.read_text()) if p.exists() else DeduplicationTracker()


def save_dedup(d: DeduplicationTracker) -> None:
    (_state_dir() / "dedup.json").write_text(d.model_dump_json(indent=2))


def _cost_file() -> Path:
    return _state_dir() / f"costs_{datetime.now():%Y-%m}.json"


def load_month_costs() -> CostTracker:
    p = _cost_file()
    return CostTracker.model_validate_json(p.read_text()) if p.exists() else CostTracker()


def add_costs(run: CostTracker) -> CostTracker:
    month = load_month_costs()
    for f in ("kling_cost_usd", "elevenlabs_cost_usd", "llm_cost_usd", "videos_generated"):
        setattr(month, f, getattr(month, f) + getattr(run, f))
    month.total_cost_usd = month.kling_cost_usd + month.elevenlabs_cost_usd + month.llm_cost_usd
    _cost_file().write_text(month.model_dump_json(indent=2))
    return month


def budget_left() -> float:
    return max(0.0, get_settings().monthly_budget_usd - load_month_costs().total_cost_usd)
