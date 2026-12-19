"""Clipping pipeline: long video (YouTube URL or local file) → vertical captioned reels.

Automatic (LLM if configured, heuristic otherwise):
  python -m workflows.clipping --source video.mp4 --count 50

Two-step, where Claude (or you) picks the moments from the transcript:
  python -m workflows.clipping --source video.mp4 --transcribe-only     # writes transcript.txt + .json
  python -m workflows.clipping --source video.mp4 --plan-file plan.json # renders the chosen clips

plan.json: {"clips": [{"start": 812.4, "end": 841.0, "content_type": "quote", "title": "...",
                       "hook_text": "...", "payoff": "...", "score": 0.9, "cold_open": [830.2, 832.5]}]}
"""
from __future__ import annotations

import csv
import hashlib
import json
import re
from datetime import datetime
from pathlib import Path
from typing import Optional

import typer

from agents.clipper import LENGTHS, ClipPick, load_plan, pick_clips, remap_words, tier_of, tighten
from config.settings import get_settings
from tools import ffmpeg_tools, reelstyle, reframe, subtitles
from tools.downloader import fetch_video
from tools.transcribe import transcribe
from workflows._common import console, print_capabilities, setup_logging

app = typer.Typer(add_completion=False, help=__doc__)


def _transcript(video: Path, language: Optional[str], progress) -> tuple[list[dict], list[dict], str, Path]:
    """Transcribe once per source file; cached by file identity so the plan step reuses it."""
    s = get_settings()
    st = video.stat()
    key = hashlib.sha1(f"{video.resolve()}|{st.st_size}|{st.st_mtime_ns}|{language}".encode()).hexdigest()[:16]
    cache = s.output_path / "cache" / "transcripts" / f"{key}.json"
    if cache.exists():
        d = json.loads(cache.read_text(encoding="utf-8"))
        progress(f"🎧 Using cached transcript ({len(d['segments'])} segments)")
        return d["segments"], d["words"], d["language"], cache
    progress("🎧 Transcribing (faster-whisper) - long videos take a while on CPU")
    cache.parent.mkdir(parents=True, exist_ok=True)
    audio = ffmpeg_tools.extract_audio(video, cache.with_suffix(".wav"))
    segments, words, lang = transcribe(audio, language)
    audio.unlink(missing_ok=True)
    cache.write_text(json.dumps({"language": lang, "segments": segments, "words": words}, ensure_ascii=False),
                     encoding="utf-8")
    return segments, words, lang, cache


def _fmt(t: float) -> str:
    return f"{int(t // 3600):d}:{int(t % 3600 // 60):02d}:{t % 60:04.1f}"


def write_readable_transcript(segments: list[dict], path: Path) -> Path:
    path.write_text("\n".join(f"[{s['start']:.1f}-{s['end']:.1f}] ({_fmt(s['start'])}) {s['text']}" for s in segments)
                    + "\n", encoding="utf-8")
    return path


def render_clip(video: Path, words: list[dict], p: ClipPick, dst: Path, cta: str, do_tighten: bool,
                cold_open: bool, layout: str = "smart", pan: str | float = "auto", caption: str = "bold",
                emoji: bool = True, progress=lambda m: None) -> dict:
    ranges = tighten(words, p.start, p.end) if do_tighten else [(p.start, p.end)]
    if cold_open and p.cold_open and len(p.cold_open) == 2 and p.start <= p.cold_open[0] < p.cold_open[1] <= p.end:
        ranges = [(p.cold_open[0], p.cold_open[1])] + ranges
    clip_words = remap_words(words, ranges)
    dur = sum(b - a for a, b in ranges)
    lay = p.layout or layout
    pn = reframe.parse_pan(p.pan if p.pan is not None else pan)
    cap = p.caption or caption
    emo = emoji if p.emoji is None else p.emoji
    vf = reframe.frame_filter(video, lay, pn, ranges, progress)
    shown = "movie" if vf == reframe.movie_filter() else "crop"
    ass, caps = reelstyle.write_reel_ass(dst.with_suffix(".ass"), clip_words, dur, p.hook_text, cta, shown, cap)
    work = dst.parent / ".emoji"; work.mkdir(exist_ok=True)
    emojis = reelstyle.emoji_overlays(caps, shown, work, dur=dur) if emo else []
    ffmpeg_tools.render_reel(video, dst, ranges, vf, ass, emojis)
    dst.with_suffix(".ass").unlink(missing_ok=True)
    final = ffmpeg_tools.probe_duration(dst)
    return {"file": dst.name, "path": str(dst), "type": p.content_type.value, "title": p.title,
            "hook": p.hook_text, "payoff": p.payoff, "source_start": round(p.start, 2), "source_end": round(p.end, 2),
            "source_timecode": _fmt(p.start), "length_sec": round(final, 1), "tier": tier_of(final),
            "cuts_removed_sec": round((p.end - p.start) - sum(b - a for a, b in ranges
                                                               if not (p.cold_open and (a, b) == tuple(p.cold_open))), 1),
            "recommended_range": "-".join(str(int(x)) for x in LENGTHS[p.content_type]),
            "score": p.score, "reason": p.reason, "layout": lay, "caption": cap, "emoji_count": len(emojis)}


def run_clipping(source: str, count: int = 3, min_len: float = 7, max_len: float = 60,
                 language: Optional[str] = None, cta: str = "", progress=lambda m: None,
                 plan_file: Optional[Path] = None, transcribe_only: bool = False, do_tighten: bool = True,
                 cold_open: bool = False, layout: str = "smart", pan: str | float = "auto", caption: str = "bold",
                 emoji: bool = True) -> list[dict]:
    s = get_settings()
    progress("⬇️  Fetching source")
    video, title = fetch_video(source, s.output_path / "cache" / "sources")
    segments, words, lang, cache = _transcript(video, language, progress)
    slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:40] or "clip"
    out_dir = s.output_path / "clips" / f"{datetime.now():%Y%m%d-%H%M%S}-{slug}"
    out_dir.mkdir(parents=True, exist_ok=True)
    total = segments[-1]["end"] if segments else ffmpeg_tools.probe_duration(video)
    if transcribe_only:
        txt = write_readable_transcript(segments, out_dir / "transcript.txt")
        (out_dir / "transcript.json").write_text(json.dumps({"language": lang, "duration": total,
                                                             "segments": segments}, ensure_ascii=False, indent=1),
                                                 encoding="utf-8")
        progress(f"📝 Transcript ({lang}, {_fmt(total)}): {txt}")
        return [{"transcript": str(txt), "language": lang, "duration": total}]

    if plan_file:
        picks = load_plan(plan_file, total)
        progress(f"✂️  Using {len(picks)} clips from {plan_file}")
    else:
        progress(f"✂️  Picking up to {count} moments from {_fmt(total)} ({len(segments)} segments, lang={lang})")
        picks = pick_clips(segments, count, min_len, max_len)

    results = []
    for n, p in enumerate(picks, 1):
        name = f"{n:02d}_{p.content_type.value}_{int(round(p.duration))}s.mp4"
        progress(f"🎬 {n}/{len(picks)} {_fmt(p.start)} {p.content_type.value} - {p.hook_text[:50]}")
        try:
            results.append(render_clip(video, words, p, out_dir / name, cta, do_tighten, cold_open, layout, pan, caption,
                                       emoji, progress))
        except Exception as e:  # noqa: BLE001 - keep going, report at the end
            results.append({"file": name, "error": str(e)[:300], "source_start": p.start, "source_end": p.end})
    (out_dir / "clips.json").write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
    cols = ["file", "type", "tier", "length_sec", "recommended_range", "source_timecode", "hook", "title", "payoff",
            "cuts_removed_sec", "score", "reason", "error"]
    with open(out_dir / "clips.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        w.writerows(results)
    write_readable_transcript(segments, out_dir / "transcript.txt")
    return results


@app.command()
def main(
    source: str = typer.Option(..., "--source", "-s", help="YouTube URL or local video path"),
    count: int = typer.Option(10, min=1, max=60, help="How many clips (automatic mode)"),
    min_len: float = typer.Option(7.0, help="Shortest clip allowed (s)"),
    max_len: float = typer.Option(60.0, help="Longest clip allowed (s)"),
    language: Optional[str] = typer.Option(None, help="Force transcription language, e.g. en, hi, id"),
    cta: str = typer.Option("", help="End text for the last 3 s, e.g. 'What do you think?' ('' = none)"),
    plan_file: Optional[Path] = typer.Option(None, "--plan-file", exists=True, help="Render clips from a plan JSON"),
    transcribe_only: bool = typer.Option(False, "--transcribe-only", help="Only write transcript.txt/.json"),
    no_tighten: bool = typer.Option(False, "--no-tighten", help="Keep pauses and filler words"),
    cold_open: bool = typer.Option(False, "--cold-open", help="Start with the plan's teaser line, then the clip"),
    layout: str = typer.Option("smart", help="smart (picks per video) | crop | movie (title band + whole picture) | blur"),
    pan: str = typer.Option("auto", help="crop position: auto (follow faces, shot by shot) | left | center | right | 0..1"),
    caption: str = typer.Option("bold", help="caption style: bold | boxed | cinema | neon"),
    no_emoji: bool = typer.Option(False, "--no-emoji", help="No colour emoji with the captions"),
) -> None:
    setup_logging()
    console.rule("[bold magenta]TikTok Viral Factory · clipping")
    print_capabilities()
    res = run_clipping(source, count, min_len, max_len, language, cta,
                       progress=lambda m: console.print(f"[cyan]→[/] {m}"), plan_file=plan_file,
                       transcribe_only=transcribe_only, do_tighten=not no_tighten, cold_open=cold_open,
                       layout=layout, pan=pan, caption=caption, emoji=not no_emoji)
    if transcribe_only:
        return
    ok = [r for r in res if "error" not in r]
    for r in ok:
        console.print(f"[green]✓[/] {r['file']}  {r['length_sec']}s {r['tier']:6} {r['type']:11} {r['hook']}")
    for r in res:
        if "error" in r:
            console.print(f"[red]✗[/] {r['file']}: {r['error']}")
    if ok:
        tiers = {t: sum(r["tier"] == t for r in ok) for t in ("short", "medium", "long")}
        console.print(f"\n{len(ok)} clips · tiers {tiers} · review sheet: {Path(ok[0]['path']).parent / 'clips.csv'}")
    if not ok:
        raise typer.Exit(1)


if __name__ == "__main__":
    app()
