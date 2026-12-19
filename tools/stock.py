"""Stock footage search + download (Pixabay primary, Pexels backup), with dedup."""
from __future__ import annotations

import hashlib
import logging
from pathlib import Path

import httpx

from config.settings import get_settings
from models.schemas import DownloadedAsset, ImageSource

log = logging.getLogger(__name__)
TIMEOUT = httpx.Timeout(30.0, connect=10.0)


def _score(w: int, h: int, dur: float, need: float) -> float:
    portrait = 2.0 if h > w else 0.0
    res = min(w, h) / 1080
    length = 1.0 if dur >= need else dur / max(need, 0.1)
    return portrait + res + length


def pixabay_video_search(query: str, count: int = 5) -> list[dict]:
    key = get_settings().pixabay_api_key
    if not key:
        return []
    r = httpx.get("https://pixabay.com/api/videos/", timeout=TIMEOUT,
                  params={"key": key, "q": query[:100], "per_page": max(3, count), "safesearch": "true"})
    r.raise_for_status()
    out = []
    for hit in r.json().get("hits", []):
        v = hit["videos"].get("large") or hit["videos"].get("medium") or {}
        if v.get("url"):
            out.append({"url": v["url"], "width": v.get("width", 0), "height": v.get("height", 0),
                        "duration": float(hit.get("duration", 0)), "source": ImageSource.PIXABAY,
                        "author": hit.get("user", "")})
    return out[:count]


def pexels_video_search(query: str, count: int = 5) -> list[dict]:
    key = get_settings().pexels_api_key
    if not key:
        return []
    r = httpx.get("https://api.pexels.com/videos/search", timeout=TIMEOUT, headers={"Authorization": key},
                  params={"query": query, "per_page": count, "orientation": "portrait"})
    r.raise_for_status()
    out = []
    for vid in r.json().get("videos", []):
        files = sorted((f for f in vid.get("video_files", []) if f.get("link")),
                       key=lambda f: abs((f.get("height") or 0) - 1920))
        if files:
            f = files[0]
            out.append({"url": f["link"], "width": f.get("width") or 0, "height": f.get("height") or 0,
                        "duration": float(vid.get("duration", 0)), "source": ImageSource.PEXELS,
                        "author": vid.get("user", {}).get("name", "")})
    return out


def download(url: str, dest_dir: Path, suffix: str = ".mp4") -> Path:
    dest_dir.mkdir(parents=True, exist_ok=True)
    path = dest_dir / (hashlib.sha1(url.encode()).hexdigest()[:16] + suffix)
    if path.exists() and path.stat().st_size > 0:
        return path
    with httpx.stream("GET", url, timeout=TIMEOUT, follow_redirects=True) as r:
        r.raise_for_status()
        with open(path, "wb") as fh:
            for chunk in r.iter_bytes():
                fh.write(chunk)
    return path


def find_stock_clip(query: str, need_sec: float, dest_dir: Path, used_urls: set[str]) -> DownloadedAsset | None:
    """Search both providers, skip clips used before, download the best-scoring one."""
    candidates: list[dict] = []
    for search in (pixabay_video_search, pexels_video_search):
        try:
            candidates += search(query)
        except httpx.HTTPError as e:
            log.warning("%s failed for %r: %s", search.__name__, query, e)
    fresh = [c for c in candidates if c["url"] not in used_urls]
    if not fresh:
        return None
    best = max(fresh, key=lambda c: _score(c["width"], c["height"], c["duration"], need_sec))
    try:
        path = download(best["url"], dest_dir)
    except httpx.HTTPError as e:
        log.warning("download failed %s: %s", best["url"], e)
        return None
    return DownloadedAsset(local_path=str(path), source=best["source"], url=best["url"], asset_type="video",
                           width=best["width"], height=best["height"], duration_sec=best["duration"],
                           query=query, photographer=best["author"])
