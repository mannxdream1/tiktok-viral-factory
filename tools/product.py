"""Product data acquisition: scrape OpenGraph/JSON-LD from a product page, or accept a name."""
from __future__ import annotations

import json
import logging
import re

import httpx
from bs4 import BeautifulSoup

from models.schemas import ProductData

log = logging.getLogger(__name__)
UA = "Mozilla/5.0 (compatible; TikTokViralFactory/1.0)"


def _num(text: str) -> int:
    digits = re.sub(r"[^\d]", "", text or "")
    return int(digits) if digits else 0


def scrape_product_page(url: str) -> ProductData:
    """Best effort: TikTok Shop/Shopee often block bots, so anything missing is left blank."""
    data = ProductData(tiktok_shop_url=url, affiliate_link=url, source="scrape")
    try:
        r = httpx.get(url, headers={"User-Agent": UA}, timeout=20, follow_redirects=True)
        r.raise_for_status()
    except httpx.HTTPError as e:
        log.warning("Could not fetch product page (%s); continuing with URL only", e)
        data.source = "url_only"
        return data
    soup = BeautifulSoup(r.text, "html.parser")

    def og(prop: str) -> str:
        tag = soup.find("meta", property=f"og:{prop}") or soup.find("meta", attrs={"name": prop})
        return (tag.get("content") or "").strip() if tag else ""

    data.product_name = og("title") or (soup.title.string.strip() if soup.title and soup.title.string else "")
    if og("image"):
        data.product_image_url = og("image")
        data.product_images = [og("image")]
    for script in soup.find_all("script", type="application/ld+json"):
        try:
            ld = json.loads(script.string or "")
        except json.JSONDecodeError:
            continue
        for item in ld if isinstance(ld, list) else [ld]:
            if isinstance(item, dict) and item.get("@type") == "Product":
                data.product_name = item.get("name") or data.product_name
                brand = item.get("brand")
                data.brand_name = brand.get("name", "") if isinstance(brand, dict) else str(brand or "")
                imgs = item.get("image")
                if imgs:
                    data.product_images = imgs if isinstance(imgs, list) else [imgs]
                    data.product_image_url = data.product_image_url or data.product_images[0]
                offers = item.get("offers") or {}
                if isinstance(offers, list):
                    offers = offers[0] if offers else {}
                data.price_idr = _num(str(offers.get("price", ""))) or data.price_idr
                rating = item.get("aggregateRating") or {}
                data.rating = float(rating.get("ratingValue") or 0)
    return data


def product_from_text(name: str) -> ProductData:
    return ProductData(product_name=name.strip(), source="user_input")
