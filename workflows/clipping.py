"""Clipping pipeline: long video (YouTube URL or local file) → vertical clips with captions + hook text.

python -m workflows.clipping --source "https://youtube.com/watch?v=..." --count 3
python -m workflows.clipping --source video.mp4
"""
from __future__ import annotations

import json
import re
from datetime import datetime
from typing import Optional

import typer

from agents.clipper import pick_clips
from config.settings import get_settings
from tools import ffmpeg_tools, subtitles
from tools.downloader import fetch_video
from tools.transcribe import transcribe
from workflows._common import console, print_capabilities, setup_logging

app = typer.Typer(add_completion=False, help=__doc__)


def run_clipping(source: str, count: int = 3, min_len: float = 15, max_len: float = 60,
                 language: Optional[str] = None, cta: str = "Follow buat part selanjutnya!",
                 progress=lambda m: None) -> list[dict]:
    s = get_settings()
    progress("⬇️  Fetching source")
    video, title = fetch_video(source, s.output_path / "cache" / "sources")
    slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:40] or "clip"
    out_dir = s.output_path / "clips" / f"{datetime.now():%Y%m%d-%H%M%S}-{slug}"
    out_dir.mkdir(parents=True, exist_ok=True)
    progress("🎧 Transcribing (faster-whisper)")
    audio = ffmpeg_tools.extract_audio(video, out_dir / "audio.wav")
    segments, words, lang = transcribe(audio, language)
    (out_dir / "transcript.json").write_text(json.dumps({"language": lang, "segments": segments}, ensure_ascii=False,
                                                        indent=1), encoding="utf-8")
    progress(f"✂️  Picking up to {count} moments ({len(segments)} transcript segments, lang={lang})")
    picks = pick_clips(segments, count, min_len, max_len)
    results = []
    for n, p in enumerate(picks, 1):
        progress(f"🎬 Rendering clip {n}: {p.start:.1f}s → {p.end:.1f}s")
        clip_words = [w for w in words if p.start <= w["start"] < p.end]
        dur = p.end - p.start
        overlays = [(p.hook_text, 0.0, min(3.0, dur), "Hook")]
        if cta:
            overlays.append((cta, max(0.0, dur - 3.0), dur, "Overlay"))
        ass = subtitles.write_ass(out_dir / f"clip_{n}.ass", clip_words, overlays, offset=p.start)
        dst = ffmpeg_tools.cut_vertical_with_audio(video, out_dir / f"clip_{n}.mp4", p.start, p.end, ass)
        (out_dir / f"clip_{n}.ass").unlink(missing_ok=True)
        results.append({"path": str(dst), "start": p.start, "end": p.end, "hook": p.hook_text,
                        "reason": p.reason, "score": p.score})
    (out_dir / "clips.json").write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
    audio.unlink(missing_ok=True)
    return results


@app.command()
def main(
    source: str = typer.Option(..., "--source", "-s", help="YouTube URL or local video path"),
    count: int = typer.Option(3, min=1, max=10),
    min_len: float = typer.Option(15.0, help="Minimum clip length (s)"),
    max_len: float = typer.Option(60.0, help="Maximum clip length (s)"),
    language: Optional[str] = typer.Option(None, help="Force transcription language, e.g. id, en"),
    cta: str = typer.Option("Follow buat part selanjutnya!", help="End-card text ('' to disable)"),
) -> None:
    setup_logging()
    console.rule("[bold magenta]TikTok Viral Factory · clipping")
    print_capabilities()
    clips = run_clipping(source, count, min_len, max_len, language, cta,
                         progress=lambda m: console.print(f"[cyan]→[/] {m}"))
    for c in clips:
        console.print(f"[green]✓[/] {c['path']}  ({c['end'] - c['start']:.1f}s) — {c['hook']}")
    if not clips:
        raise typer.Exit(1)


if __name__ == "__main__":
    app()
