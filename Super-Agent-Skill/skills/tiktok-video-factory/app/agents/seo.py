"""SEO agent: caption + 5 hashtags (2 trending, 2 niche, 1 specific) + search keywords."""
from __future__ import annotations

import re

from models.schemas import ResearchBrief, ScriptVariation, SEOPackage
from utils.llm import ask_structured

SYSTEM = ("You optimize TikTok captions for Indonesian TikTok search. Caption: natural, keyword-rich, max 150 chars, "
          "no hashtags inside it. Exactly 5 hashtags: 2 trending (e.g. #fyp #racuntiktok), 2 niche, 1 very specific. "
          "Hashtags start with # and contain no spaces.")


def _tag(s: str) -> str:
    return "#" + re.sub(r"[^0-9a-zA-Z]", "", s).lower()


def run(brief: ResearchBrief, script: ScriptVariation) -> SEOPackage:
    out = ask_structured(SYSTEM, f"Research: {brief.model_dump_json()}\nScript: {script.full_narration}", SEOPackage)
    if out:
        out.caption = out.caption[:150]
        out.hashtags = [_tag(h) for h in out.hashtags if _tag(h) != "#"][:5]
        return out
    name = brief.product.product_name
    cat = brief.product.category or "skincare"
    return SEOPackage(caption=f"Review jujur {name}, worth it gak? Cek sampai habis ya!"[:150],
                      hashtags=["#fyp", "#racuntiktok", _tag(cat), "#skincareroutine", _tag(" ".join(name.split()[:2]))],
                      keywords=brief.trending_keywords[:5])
