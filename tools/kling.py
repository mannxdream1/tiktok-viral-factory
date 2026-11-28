"""Kling AI product hero shots via fal.ai, with retry + budget guard."""
from __future__ import annotations

import logging
from pathlib import Path

from config.settings import get_settings
from models.schemas import KlingVideoResult
from tools.stock import download

log = logging.getLogger(__name__)
USD_PER_SEC = 0.07

PROMPT_TEMPLATES = {
    "skincare": ("The {product} bottle falls gracefully into crystal clear water with fresh fruit slices, "
                 "dramatic water splash in slow motion, product rises to front center, soft cinematic "
                 "studio lighting, vertical 9:16, photorealistic"),
    "makeup": ("Close-up of {product} rotating slowly on a glossy pink pedestal, sparkling light "
               "particles, luxury beauty commercial lighting, shallow depth of field, vertical 9:16"),
    "haircare": ("{product} bottle surrounded by flowing silky hair strands and botanical leaves, "
                 "gentle breeze, warm golden light, premium commercial, vertical 9:16"),
    "bodycare": ("{product} on wet marble with water droplets and fresh flowers, slow dolly-in, "
                 "clean spa atmosphere, soft daylight, vertical 9:16"),
}

CATEGORY_KEYWORDS = {
    "makeup": ["lip", "foundation", "cushion", "mascara", "eyeshadow", "blush", "makeup", "bedak"],
    "haircare": ["hair", "shampoo", "rambut", "conditioner"],
    "bodycare": ["body", "lotion", "scrub", "sabun", "deodorant"],
}


def prompt_for(product_name: str, category: str = "", custom: str = "") -> str:
    if custom:
        return custom
    cat = "skincare"
    hay = f"{product_name} {category}".lower()
    for key, words in CATEGORY_KEYWORDS.items():
        if any(w in hay for w in words):
            cat = key
            break
    return PROMPT_TEMPLATES[cat].format(product=product_name or "skincare product")


def generate(image_url: str, prompt: str, dest_dir: Path, budget_left_usd: float,
             duration: int | None = None) -> KlingVideoResult:
    s = get_settings()
    duration = duration or s.kling_default_duration
    cost = duration * USD_PER_SEC
    if not s.has_fal or not image_url:
        return KlingVideoResult(prompt_used=prompt, product_image_url=image_url, success=False)
    if cost > budget_left_usd:
        log.warning("Kling skipped: $%.2f would exceed remaining budget $%.2f", cost, budget_left_usd)
        return KlingVideoResult(prompt_used=prompt, product_image_url=image_url, success=False)

    import os
    import fal_client
    os.environ.setdefault("FAL_KEY", s.fal_key)
    attempts = 0
    spent = 0.0
    for attempts in range(1, s.kling_max_retries + 2):
        try:
            result = fal_client.subscribe(s.kling_model, arguments={
                "image_url": image_url, "prompt": prompt, "duration": str(duration), "aspect_ratio": "9:16"})
            spent += cost
            url = result["video"]["url"]
            path = download(url, dest_dir)
            return KlingVideoResult(local_path=str(path), remote_url=url, prompt_used=prompt,
                                    product_image_url=image_url, duration_sec=float(duration),
                                    cost_usd=spent, retries=attempts - 1, success=True)
        except Exception as e:  # noqa: BLE001
            log.warning("Kling attempt %d failed: %s", attempts, e)
    return KlingVideoResult(prompt_used=prompt, product_image_url=image_url, cost_usd=spent,
                            retries=attempts, success=False)
