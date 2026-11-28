"""Strategy agent: hook formula, angle, timing, duration."""
from __future__ import annotations

from models.schemas import ContentStrategy, HookFormula, ResearchBrief
from utils.llm import ask_structured

SYSTEM = ("You are a TikTok content strategist for Indonesian beauty affiliates. Pick ONE hook formula and a "
          "specific story angle. Duration 15-35 seconds. Beauty posts perform best 19:00-21:00 WIB.")


def run(brief: ResearchBrief, feedback: str = "") -> ContentStrategy:
    prompt = f"Research brief: {brief.model_dump_json()}"
    if feedback:
        prompt += f"\nPerformance feedback from past videos: {feedback}"
    out = ask_structured(SYSTEM, prompt, ContentStrategy)
    if out:
        out.duration_seconds = min(35, max(15, out.duration_seconds or 25))
        return out
    gap = brief.market_gaps[0] if brief.market_gaps else "problem-first storytelling"
    return ContentStrategy(hook_formula=HookFormula.NEGATIVE_HOOK, angle=gap, posting_time="19:00",
                           duration_seconds=25, strategy_notes="template fallback")
