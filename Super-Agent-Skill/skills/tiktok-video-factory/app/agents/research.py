"""Research agent: product data + audience + angles."""
from __future__ import annotations

from pydantic import BaseModel, Field

from models.schemas import ProductData, ResearchBrief
from tools.product import product_from_text, scrape_product_page
from utils.llm import ask_structured


class _ResearchLLM(BaseModel):
    category: str = Field(description="product category, e.g. sunscreen, serum, lipstick")
    key_benefits: list[str] = Field(description="3-5 concrete benefits")
    target_skin_type: str = ""
    target_audience: str
    competitor_analysis: list[str] = Field(description="what typical competitor videos do")
    market_gaps: list[str] = Field(description="angles competitors miss")
    trending_keywords: list[str] = Field(description="TikTok search keywords, Indonesian")


SYSTEM = ("You are a TikTok Shop market researcher for the Indonesian beauty & personal care niche. "
          "Be specific and realistic. Never invent sales numbers, ratings or certifications that were not given.")


def run(product: str, niche: str = "beauty_skincare", audience: str = "cewek 18-25") -> ResearchBrief:
    data: ProductData = scrape_product_page(product) if product.startswith("http") else product_from_text(product)
    if not data.product_name:
        data.product_name = "produk skincare ini"
    out = ask_structured(SYSTEM, f"Product data: {data.model_dump_json()}\nNiche: {niche}\nAudience: {audience}",
                         _ResearchLLM)
    if out:
        data.category = data.category or out.category
        data.key_benefits = data.key_benefits or out.key_benefits
        data.target_skin_type = data.target_skin_type or out.target_skin_type
        return ResearchBrief(product=data, target_audience=out.target_audience or audience,
                             competitor_analysis=out.competitor_analysis, market_gaps=out.market_gaps,
                             trending_keywords=out.trending_keywords, raw_insights="llm")
    # Template fallback (no LLM configured)
    name = data.product_name
    data.key_benefits = data.key_benefits or ["ringan di kulit", "cepat meresap", "cocok dipakai harian"]
    return ResearchBrief(
        product=data, target_audience=audience,
        competitor_analysis=["Kebanyakan video cuma unboxing tanpa cerita"],
        market_gaps=["Tunjukkan masalah nyata dulu, baru produknya"],
        trending_keywords=[name.lower(), "skincare murah", "racun tiktok", "glowing"],
        raw_insights="template")
