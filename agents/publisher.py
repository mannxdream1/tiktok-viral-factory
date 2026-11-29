"""Publisher: writes an upload-ready folder (video, caption.txt, hashtags.txt, schedule.json)."""
from __future__ import annotations

import json
import shutil
from datetime import datetime, timedelta
from pathlib import Path

from models.schemas import ContentStrategy, PublishPackage, ScriptVariation, SEOPackage, VideoOutput


def next_slot(hhmm: str) -> str:
    try:
        h, m = (int(x) for x in hhmm.split(":")[:2])
    except ValueError:
        h, m = 19, 0
    now = datetime.now()
    slot = now.replace(hour=h, minute=m, second=0, microsecond=0)
    if slot <= now:
        slot += timedelta(days=1)
    return slot.isoformat(timespec="minutes")


def run(video: VideoOutput, seo: SEOPackage, script: ScriptVariation, strategy: ContentStrategy,
        affiliate_link: str, out_dir: Path) -> PublishPackage:
    pkg_dir = out_dir / f"post_{script.variation_id}"
    pkg_dir.mkdir(parents=True, exist_ok=True)
    video_dst = pkg_dir / "video.mp4"
    shutil.copy2(video.video_path, video_dst)
    if video.thumbnail_path:
        shutil.copy2(video.thumbnail_path, pkg_dir / "thumbnail.jpg")
    caption = f"{seo.caption}\n\n{' '.join(seo.hashtags)}"
    (pkg_dir / "caption.txt").write_text(caption + "\n", encoding="utf-8")
    (pkg_dir / "hashtags.txt").write_text(" ".join(seo.hashtags) + "\n", encoding="utf-8")
    (pkg_dir / "script.txt").write_text(
        "\n".join(f"[{s.start_sec:>4.1f}-{s.end_sec:>4.1f}s] {s.segment_role.upper():9} {s.narration}"
                  for s in script.segments) + "\n", encoding="utf-8")
    scheduled = next_slot(strategy.posting_time)
    pkg = PublishPackage(video=video.model_copy(update={"video_path": str(video_dst)}), seo=seo, script=script,
                         strategy=strategy, scheduled_time=scheduled, affiliate_link=affiliate_link, status="ready")
    (pkg_dir / "schedule.json").write_text(json.dumps({
        "scheduled_time": scheduled, "timezone": "local (WIB recommended)", "variation": script.variation_id,
        "hook_formula": script.hook_formula.value, "affiliate_link": affiliate_link,
        "has_voiceover": video.has_voiceover, "status": pkg.status}, indent=2), encoding="utf-8")
    return pkg
