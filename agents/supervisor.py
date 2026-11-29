"""Supervisor: LangGraph pipeline research → strategy → script → (seo, produce, QA, publish) per variation."""
from __future__ import annotations

import logging
import re
from datetime import datetime
from pathlib import Path
from typing import Callable

from langgraph.graph import END, START, StateGraph

from agents import analytics, producer, publisher, research, script_writer, seo, strategy
from config.settings import get_settings
from models.schemas import AgentState, ContentRequest, CostTracker
from tools import tracking

log = logging.getLogger(__name__)
Progress = Callable[[str], None]


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:40] or "video"


def _retry(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except Exception as e:  # noqa: BLE001 - plan: retry once, then surface
        log.warning("%s failed (%s), retrying once", getattr(fn, "__module__", fn), e)
        return fn(*args, **kwargs)


def build_graph(out_dir: Path, variations: int, render: bool, progress: Progress,
                preset: dict | None = None):
    preset = preset or {}
    def n_research(st: AgentState) -> dict:
        progress("🔍 Research")
        r = st.request
        brief = _retry(research.run, r.product, r.niche, r.target_audience)
        if preset.get("product"):
            merged = brief.product.model_dump()
            merged.update({k: v for k, v in preset["product"].model_dump().items() if v})
            brief.product = type(brief.product).model_validate(merged)
        return {"research": brief, "current_agent": "research"}

    def n_strategy(st: AgentState) -> dict:
        progress("✍️  Strategy")
        return {"strategy": _retry(strategy.run, st.research, analytics.feedback_text()), "current_agent": "strategy"}

    def n_script(st: AgentState) -> dict:
        if preset.get("scripts"):
            progress("📝 Using provided scripts")
            pkg = preset["scripts"]
        else:
            progress("📝 Script writer (3 variations)")
            pkg = _retry(script_writer.run, st.research, st.strategy)
        pkg.variations = pkg.variations[:variations]
        return {"scripts": pkg, "current_agent": "script"}

    def n_produce(st: AgentState) -> dict:
        dedup = tracking.load_dedup()
        costs = CostTracker()
        videos, packages = [], []
        first_seo = None
        for v in st.scripts.variations:
            progress(f"🏷️  SEO for variation {v.variation_id}")
            seo_pkg = preset.get("seo") or _retry(seo.run, st.research, v)
            first_seo = first_seo or seo_pkg
            if not render:
                continue
            progress(f"🎬 Producing variation {v.variation_id}")
            try:
                video, k_cost, t_cost = producer.run(v, st.research.product, out_dir, dedup, tracking.budget_left())
            except Exception as e:  # noqa: BLE001 - skip this variation, keep the others
                log.error("Producer failed for %s: %s", v.variation_id, e)
                continue
            costs.kling_cost_usd += k_cost
            costs.elevenlabs_cost_usd += t_cost
            costs.videos_generated += 1
            # QA gate
            if video.duration_seconds < 3 or not Path(video.video_path).exists():
                log.error("QA rejected variation %s (duration %.1fs)", v.variation_id, video.duration_seconds)
                continue
            videos.append(video)
            progress(f"📱 Packaging variation {v.variation_id}")
            packages.append(publisher.run(video, seo_pkg, v, st.strategy,
                                          st.research.product.affiliate_link, out_dir))
        tracking.save_dedup(dedup)
        costs.total_cost_usd = costs.kling_cost_usd + costs.elevenlabs_cost_usd
        tracking.add_costs(costs)
        return {"seo": first_seo or st.seo, "videos": videos, "publish_packages": packages, "costs": costs,
                "dedup": dedup, "current_agent": "publisher"}

    g = StateGraph(AgentState)
    g.add_node("research", n_research)
    g.add_node("strategy", n_strategy)
    g.add_node("script", n_script)
    g.add_node("produce", n_produce)
    g.add_edge(START, "research")
    g.add_edge("research", "strategy")
    g.add_edge("strategy", "script")
    g.add_edge("script", "produce")
    g.add_edge("produce", END)
    return g.compile()


def run_pipeline(request: ContentRequest, variations: int = 3, render: bool = True,
                 progress: Progress = lambda m: None, out_dir: Path | None = None,
                 preset: dict | None = None) -> AgentState:
    """preset may hold {"scripts": ScriptPackage, "seo": SEOPackage, "product": ProductData} written elsewhere
    (e.g. by Claude) to skip the matching LLM steps."""
    out_dir = out_dir or (get_settings().output_path / "runs" /
                          f"{datetime.now():%Y%m%d-%H%M%S}-{_slug(request.product)}")
    out_dir.mkdir(parents=True, exist_ok=True)
    graph = build_graph(out_dir, variations, render, progress, preset)
    result = graph.invoke(AgentState(request=request))
    state = AgentState.model_validate(result)
    (out_dir / "run.json").write_text(state.model_dump_json(indent=2, exclude={"messages"}), encoding="utf-8")
    return state
