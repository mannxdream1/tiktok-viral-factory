"""Producer: turns a ScriptVariation into a 1080x1920 MP4 (stock + Kling + overlays + voice + karaoke subs)."""
from __future__ import annotations

import logging
from pathlib import Path

from config.settings import get_settings
from models.schemas import (DeduplicationTracker, ProductData, ScriptVariation, SFXType, VideoOutput,
                            VisualType)
from tools import ffmpeg_tools, kling, stock, subtitles, tts

log = logging.getLogger(__name__)
SEGMENT_COLORS = ["0x1a1a2e", "0x2d1b3d", "0x3d1b2b", "0x1b2d3d", "0x2b3d1b"]


def _segment_bounds(script: ScriptVariation, words: list[dict], total: float) -> list[tuple[float, float]]:
    """Align segment boundaries to where each segment's first word is actually spoken."""
    bounds, idx = [], 0
    starts = []
    for seg in script.segments:
        n = len(seg.narration.split())
        starts.append(words[idx]["start"] if idx < len(words) and n else None)
        idx += n
    # segments with no narration borrow time proportionally from the plan
    planned_total = max(0.1, sum(s.end_sec - s.start_sec for s in script.segments))
    t = 0.0
    for i, seg in enumerate(script.segments):
        start = 0.0 if i == 0 else (starts[i] if starts[i] is not None else t)
        nxt = next((starts[j] for j in range(i + 1, len(starts)) if starts[j] is not None), None)
        end = nxt if nxt is not None else (total if i == len(script.segments) - 1
                                           else start + (seg.end_sec - seg.start_sec) / planned_total * total)
        end = max(end, start + 0.8)
        bounds.append((start, end))
        t = end
    # last segment always runs to the end of the voiceover (+ a short tail)
    s, _ = bounds[-1]
    bounds[-1] = (s, max(total + 0.4, s + 0.8))
    return bounds


def _sfx_file(kind: SFXType) -> Path | None:
    if kind == SFXType.NONE:
        return None
    for ext in (".mp3", ".wav", ".ogg"):
        for p in sorted(Path("sfx").glob(f"{kind.value}*{ext}")):
            return p
    return None


def run(script: ScriptVariation, product: ProductData, out_dir: Path, dedup: DeduplicationTracker,
        budget_left_usd: float) -> tuple[VideoOutput, float, float]:
    """Return (video_output, kling_cost, tts_cost)."""
    s = get_settings()
    work = out_dir / f"work_{script.variation_id}"
    work.mkdir(parents=True, exist_ok=True)
    cache = s.output_path / "cache"

    voice_path, words, tts_cost, real_voice = tts.synthesize(script.full_narration, work / "voice.mp3")
    total = ffmpeg_tools.probe_duration(voice_path) or (words[-1]["end"] if words else 10.0)
    bounds = _segment_bounds(script, words, total)

    product_image: Path | None = None
    if product.product_image_url:
        try:
            product_image = stock.download(product.product_image_url, cache / "products", suffix=".jpg")
        except Exception as e:  # noqa: BLE001
            log.warning("product image download failed: %s", e)

    used = set(dedup.used_stock_urls)
    clips, overlays, sfx_events, stock_used, kling_used = [], [], [], [], []
    kling_cost = 0.0
    for i, (seg, (start, end)) in enumerate(zip(script.segments, bounds)):
        dur = end - start
        clip = work / f"seg_{i:02d}.mp4"
        made = False
        if seg.visual_type == VisualType.AI_GENERATED:
            prompt = kling.prompt_for(product.product_name, product.category, seg.kling_prompt)
            res = kling.generate(product.product_image_url, prompt, cache / "kling", budget_left_usd - kling_cost)
            kling_cost += res.cost_usd
            if res.success:
                ffmpeg_tools.normalize_clip(res.local_path, clip, dur)
                kling_used.append(res)
                dedup.used_kling_prompts.append(prompt)
                made = True
        if not made and seg.stock_search_query and s.has_image_api:
            asset = stock.find_stock_clip(seg.stock_search_query, dur, cache / "stock", used)
            if asset:
                ffmpeg_tools.normalize_clip(asset.local_path, clip, dur)
                used.add(asset.url)
                dedup.used_stock_urls.append(asset.url)
                stock_used.append(asset.url)
                made = True
        if not made and product_image:
            ffmpeg_tools.image_to_clip(product_image, clip, dur)
            made = True
        if not made:
            ffmpeg_tools.color_clip(clip, dur, SEGMENT_COLORS[i % len(SEGMENT_COLORS)])
        clips.append(clip)

        if seg.on_screen_text:
            style = "Hook" if seg.segment_role in ("hook", "cta") or seg.text_style == "big_center" else "Overlay"
            overlays.append((seg.on_screen_text, start, end, style))
        sfx = _sfx_file(seg.sfx_type)
        if sfx:
            sfx_events.append((start, sfx))

    visual = ffmpeg_tools.concat_clips(clips, work / "visual.mp4")
    ass = subtitles.write_ass(work / "subs.ass", words, overlays)
    music = next(iter(sorted(Path("sfx").glob("music*.mp3"))), None)
    final = out_dir / f"video_{script.variation_id}.mp4"
    ffmpeg_tools.compose_final(visual, voice_path, final, ass_subs=ass, music=music, sfx=sfx_events)
    thumb = ffmpeg_tools.thumbnail(final, out_dir / f"thumb_{script.variation_id}.jpg", at=min(1.0, total / 2))
    return (VideoOutput(video_path=str(final), thumbnail_path=str(thumb),
                        duration_seconds=ffmpeg_tools.probe_duration(final), width=s.video_width,
                        height=s.video_height, has_subtitles=True, has_voiceover=real_voice,
                        stock_clips_used=stock_used, kling_shots_used=kling_used,
                        total_cost_usd=kling_cost + tts_cost), kling_cost, tts_cost)
