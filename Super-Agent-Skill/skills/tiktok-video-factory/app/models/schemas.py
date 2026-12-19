"""
TikTok Viral Factory - Data Schemas

Pydantic models that define the data flowing between agents.
"""
from __future__ import annotations

from pydantic import BaseModel, Field
from enum import Enum
from typing import Optional


# ──────────────────────────────────────────────
# Enums
# ──────────────────────────────────────────────

class HookFormula(str, Enum):
    BOLD_STATEMENT = "bold_statement"
    CURIOSITY_GAP = "curiosity_gap"
    SOCIAL_PROOF = "social_proof"
    PATTERN_INTERRUPT = "pattern_interrupt"
    NEGATIVE_HOOK = "negative_hook"
    BEFORE_AFTER = "before_after"


class ContentType(str, Enum):
    FACELESS = "faceless"
    CLIPPING = "clipping"


class PipelineType(str, Enum):
    FACELESS = "faceless"
    CLIPPING = "clipping"
    BATCH = "batch"


class VisualType(str, Enum):
    """Classification for each video segment's visual source."""
    STOCK_FOOTAGE = "stock_footage"       # Pixabay/Pexels video clip
    AI_GENERATED = "ai_generated"         # Kling AI product hero shot
    INFO_OVERLAY = "info_overlay"         # FFmpeg text/graphics overlay
    PRODUCT_SCREENSHOT = "product_screenshot"  # TikTok Shop screenshot
    MIXED = "mixed"                       # Multiple sources layered


class SFXType(str, Enum):
    """Sound effect types for transitions and emphasis."""
    DRAMATIC_BOOM = "dramatic_boom"
    WHOOSH = "whoosh"
    SPLASH = "splash"
    DING = "ding"
    CASH_REGISTER = "cash_register"
    ERROR_BUZZ = "error_buzz"
    MAGICAL_CHIME = "magical_chime"
    NOTIFICATION = "notification"
    NONE = "none"


class ImageSource(str, Enum):
    PEXELS = "pexels"
    PIXABAY = "pixabay"
    AI_GENERATED = "ai_generated"
    LOCAL = "local"


# ──────────────────────────────────────────────
# Product Data
# ──────────────────────────────────────────────

class ProductData(BaseModel):
    """Product information acquired from TikTok Shop / marketplace."""
    product_name: str = ""
    brand_name: str = ""
    category: str = ""                    # e.g. "sunscreen", "moisturizer", "serum"
    price_idr: int = 0                    # price in Rupiah
    commission_rate: float = 0.0          # affiliate commission % (15-25%)
    rating: float = 0.0                   # star rating
    sold_count: int = 0                   # units sold
    product_image_url: str = ""           # main product image URL (for Kling AI input)
    product_images: list[str] = Field(default_factory=list)  # all product images
    tiktok_shop_url: str = ""             # link to TikTok Shop product page
    affiliate_link: str = ""              # affiliate tracking link
    key_benefits: list[str] = Field(default_factory=list)  # e.g. ["SPF 50", "PA++++", "ringan"]
    ingredients: list[str] = Field(default_factory=list)    # e.g. ["niacinamide", "hyaluronic acid"]
    target_skin_type: str = ""            # e.g. "oily", "dry", "combination", "all"
    source: str = ""                      # where data was acquired from


# ──────────────────────────────────────────────
# Agent Output Models
# ──────────────────────────────────────────────

class ResearchBrief(BaseModel):
    """Output from Research Agent."""
    product: ProductData = Field(default_factory=ProductData)
    target_audience: str = ""
    competitor_analysis: list[str] = Field(default_factory=list)
    competitor_video_examples: list[str] = Field(default_factory=list)
    market_gaps: list[str] = Field(default_factory=list)
    trending_keywords: list[str] = Field(default_factory=list)
    trending_sounds: list[str] = Field(default_factory=list)
    raw_insights: str = ""


class ContentStrategy(BaseModel):
    """Output from Strategy Agent."""
    hook_formula: HookFormula = HookFormula.BOLD_STATEMENT
    angle: str = ""
    content_type: ContentType = ContentType.FACELESS
    posting_time: str = "19:00"
    audio_suggestion: str = ""
    duration_seconds: int = 25
    strategy_notes: str = ""


class TimestampedScript(BaseModel):
    """A single segment of a video script."""
    start_sec: float = 0.0
    end_sec: float = 0.0
    segment_role: str = ""                # "hook" | "problem" | "agitation" | "solution" | "cta"
    narration: str = ""                   # voiceover text
    visual_type: VisualType = VisualType.STOCK_FOOTAGE
    visual_description: str = ""          # human-readable visual description
    stock_search_query: str = ""          # Pixabay/Pexels search query (for stock_footage)
    kling_prompt: str = ""                # Kling AI prompt (for ai_generated)
    on_screen_text: str = ""              # text overlay
    sfx_type: SFXType = SFXType.NONE      # sound effect at transition
    text_style: str = ""                  # "big_center" | "subtitle" | "bullet_list" | "price_tag"


class ScriptVariation(BaseModel):
    """One script variation."""
    variation_id: str = "A"
    title: str = ""
    hook_formula: HookFormula = HookFormula.BOLD_STATEMENT
    segments: list[TimestampedScript] = Field(default_factory=list)
    full_narration: str = ""
    cta: str = "Klik keranjang kuning sekarang!"


class ScriptPackage(BaseModel):
    """Output from Script Writer Agent — multiple variations."""
    variations: list[ScriptVariation] = Field(default_factory=list)


class SEOPackage(BaseModel):
    """Output from SEO Agent."""
    caption: str = ""
    hashtags: list[str] = Field(default_factory=list)
    keywords: list[str] = Field(default_factory=list)
    sound_name: str = ""
    sound_url: str = ""


class DownloadedAsset(BaseModel):
    """A downloaded media asset (video/image/audio) with metadata."""
    local_path: str = ""
    source: ImageSource = ImageSource.PIXABAY
    url: str = ""
    asset_type: str = "video"             # "video" | "image" | "audio" | "sfx"
    width: int = 0
    height: int = 0
    duration_sec: float = 0.0
    query: str = ""
    photographer: str = ""


class KlingVideoResult(BaseModel):
    """Result from Kling AI video generation."""
    local_path: str = ""
    remote_url: str = ""
    prompt_used: str = ""
    product_image_url: str = ""
    duration_sec: float = 5.0
    cost_usd: float = 0.0
    retries: int = 0
    success: bool = True


class VideoOutput(BaseModel):
    """Output from Producer Agent."""
    video_path: str = ""
    thumbnail_path: str = ""
    duration_seconds: float = 0.0
    width: int = 1080
    height: int = 1920
    has_subtitles: bool = True
    has_voiceover: bool = True
    stock_clips_used: list[str] = Field(default_factory=list)     # paths for dedup tracking
    kling_shots_used: list[KlingVideoResult] = Field(default_factory=list)
    total_cost_usd: float = 0.0           # Kling + ElevenLabs cost for this video


class PublishPackage(BaseModel):
    """Final package ready for publishing."""
    video: VideoOutput = Field(default_factory=VideoOutput)
    seo: SEOPackage = Field(default_factory=SEOPackage)
    script: ScriptVariation = Field(default_factory=ScriptVariation)
    strategy: ContentStrategy = Field(default_factory=ContentStrategy)
    scheduled_time: str = ""
    affiliate_link: str = ""
    status: str = "ready"  # ready | published | failed


class AnalyticsReport(BaseModel):
    """Output from Analytics Agent."""
    total_views: int = 0
    total_likes: int = 0
    total_comments: int = 0
    total_shares: int = 0
    completion_rate: float = 0.0
    best_performing_hook: HookFormula | None = None
    best_posting_time: str = ""
    total_commission_earned: float = 0.0
    total_spend_usd: float = 0.0
    improvement_suggestions: list[str] = Field(default_factory=list)


# ──────────────────────────────────────────────
# Shared State (flows through LangGraph)
# ──────────────────────────────────────────────

class ContentRequest(BaseModel):
    """User's input request."""
    command: str = ""
    product: str = ""
    niche: str = "beauty_skincare"
    target_audience: str = "cewek 18-25"
    pipeline: PipelineType = PipelineType.FACELESS
    source_url: str = ""  # For clipping pipeline
    count: int = 1  # For batch pipeline


class CostTracker(BaseModel):
    """Track API costs per run."""
    kling_cost_usd: float = 0.0
    elevenlabs_cost_usd: float = 0.0
    llm_cost_usd: float = 0.0
    total_cost_usd: float = 0.0
    videos_generated: int = 0


class DeduplicationTracker(BaseModel):
    """Track used stock footage to prevent repetition."""
    used_stock_urls: list[str] = Field(default_factory=list)
    used_product_ids: list[str] = Field(default_factory=list)
    used_kling_prompts: list[str] = Field(default_factory=list)


class AgentState(BaseModel):
    """The shared state that flows through all agents in the graph."""
    request: ContentRequest = Field(default_factory=ContentRequest)
    research: ResearchBrief = Field(default_factory=ResearchBrief)
    strategy: ContentStrategy = Field(default_factory=ContentStrategy)
    scripts: ScriptPackage = Field(default_factory=ScriptPackage)
    seo: SEOPackage = Field(default_factory=SEOPackage)
    assets: list[DownloadedAsset] = Field(default_factory=list)
    kling_results: list[KlingVideoResult] = Field(default_factory=list)
    videos: list[VideoOutput] = Field(default_factory=list)
    publish_packages: list[PublishPackage] = Field(default_factory=list)
    analytics: AnalyticsReport = Field(default_factory=AnalyticsReport)

    # Cost & dedup tracking
    costs: CostTracker = Field(default_factory=CostTracker)
    dedup: DeduplicationTracker = Field(default_factory=DeduplicationTracker)

    # Control flow
    current_agent: str = ""
    error: str = ""
    approved: bool = False
    messages: list[dict] = Field(default_factory=list)


# Fix forward references
ScriptPackage.model_rebuild()
ScriptVariation.model_rebuild()
