"""Script writer: 3 timestamped variations (A/B/C) in natural Indonesian."""
from __future__ import annotations

from models.schemas import (ContentStrategy, HookFormula, ResearchBrief, ScriptPackage, ScriptVariation,
                            SFXType, TimestampedScript, VisualType)
from utils.llm import ask_structured


def short(text: str, limit: int = 32) -> str:
    """Trim to a word boundary for on-screen text."""
    text = text.strip()
    if len(text) <= limit:
        return text
    cut = text[:limit].rsplit(" ", 1)[0]
    return cut.rstrip(",.;:") + "…"

SYSTEM = """You write TikTok Shop affiliate scripts in casual, natural Bahasa Indonesia (gaya ngobrol, bukan iklan TV).
Write exactly 3 variations (variation_id A, B, C): A and B share the angle with different hooks, C is a different approach.
Each variation has 4-6 segments with contiguous start_sec/end_sec covering the target duration.
Roles in order: hook (0-3s), problem, solution, cta. Narration speed ~2.5 words/second - fit the timing.
Use visual_type stock_footage for human moments (write an ENGLISH stock_search_query), ai_generated for the product
hero shot (exactly one per variation), info_overlay for price/benefit cards. on_screen_text max 6 words.
Do not invent claims (SPF, BPOM, clinical results, sales numbers) that are not in the research brief.
full_narration must equal the segment narrations joined with spaces."""


def _template(brief: ResearchBrief, strategy: ContentStrategy) -> ScriptPackage:
    name = brief.product.product_name
    benefits = brief.product.key_benefits[:3] or ["ringan", "cepat meresap"]
    hooks = {
        "A": (HookFormula.NEGATIVE_HOOK, f"Jangan beli {name} sebelum nonton ini."),
        "B": (HookFormula.CURIOSITY_GAP, f"Ini alasan {name} lagi rame banget di TikTok."),
        "C": (HookFormula.BEFORE_AFTER, "Dulu kulitku kusam, sekarang beda banget."),
    }
    total = strategy.duration_seconds
    variations = []
    for vid, (formula, hook) in hooks.items():
        segs = [
            TimestampedScript(start_sec=0, end_sec=3, segment_role="hook", narration=hook,
                              visual_type=VisualType.STOCK_FOOTAGE, stock_search_query="woman looking in mirror skincare",
                              on_screen_text=short(hook.split(".")[0]), sfx_type=SFXType.DRAMATIC_BOOM,
                              text_style="big_center"),
            TimestampedScript(start_sec=3, end_sec=9, segment_role="problem",
                              narration="Udah coba macem-macem produk, tapi hasilnya gitu-gitu aja.",
                              visual_type=VisualType.STOCK_FOOTAGE, stock_search_query="woman tired skin face closeup",
                              on_screen_text="Hasilnya gitu-gitu aja?", sfx_type=SFXType.WHOOSH),
            TimestampedScript(start_sec=9, end_sec=14, segment_role="solution",
                              narration=f"Terus aku nemu {name}.", visual_type=VisualType.AI_GENERATED,
                              visual_description="product hero shot", on_screen_text=short(name),
                              sfx_type=SFXType.SPLASH),
            TimestampedScript(start_sec=14, end_sec=total - 5, segment_role="solution",
                              narration="Yang aku suka: " + ", ".join(benefits) + ".",
                              visual_type=VisualType.INFO_OVERLAY, stock_search_query="glowing skin woman smiling",
                              on_screen_text=" • ".join(short(b, 18) for b in benefits[:2]), sfx_type=SFXType.DING,
                              text_style="bullet_list"),
            TimestampedScript(start_sec=total - 5, end_sec=total, segment_role="cta",
                              narration="Cek keranjang kuning sekarang, mumpung lagi promo!",
                              visual_type=VisualType.INFO_OVERLAY, on_screen_text="Cek keranjang kuning!",
                              sfx_type=SFXType.CASH_REGISTER, text_style="big_center"),
        ]
        variations.append(ScriptVariation(variation_id=vid, title=f"{name} - {formula.value}", hook_formula=formula,
                                          segments=segs, full_narration=" ".join(s.narration for s in segs)))
    return ScriptPackage(variations=variations)


def run(brief: ResearchBrief, strategy: ContentStrategy) -> ScriptPackage:
    out = ask_structured(SYSTEM, f"Research: {brief.model_dump_json()}\nStrategy: {strategy.model_dump_json()}",
                         ScriptPackage)
    if out and out.variations:
        for v in out.variations:
            for seg in v.segments:
                seg.on_screen_text = short(seg.on_screen_text, 40)
            v.full_narration = " ".join(s.narration.strip() for s in v.segments if s.narration.strip())
        return out
    return _template(brief, strategy)
