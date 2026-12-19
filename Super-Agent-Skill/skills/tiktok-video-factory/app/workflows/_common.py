from __future__ import annotations

import logging

from rich.console import Console
from rich.logging import RichHandler

from config.settings import get_settings

console = Console()


def setup_logging() -> None:
    logging.basicConfig(level=get_settings().log_level, format="%(message)s",
                        handlers=[RichHandler(console=console, show_path=False)])
    for noisy in ("httpx", "httpcore", "faster_whisper"):
        logging.getLogger(noisy).setLevel(logging.WARNING)


def capability_report() -> list[tuple[str, bool, str]]:
    from tools.ffmpeg_tools import has_ffmpeg
    from utils.llm import llm_available
    s = get_settings()
    return [
        ("FFmpeg", has_ffmpeg(), "required"),
        ("LLM (OPENAI_API_KEY)", llm_available(), "template scripts without it"),
        ("ElevenLabs voice", s.has_elevenlabs, "silent preview track without it"),
        ("Stock footage (Pixabay/Pexels)", s.has_image_api, "product image / color backgrounds without it"),
        ("Kling AI (FAL_KEY)", s.has_fal, "product image zoom without it"),
        ("TikTok auto-post", s.has_tiktok_api, "manual upload package"),
    ]


def print_capabilities() -> None:
    for name, ok, note in capability_report():
        console.print(f"  {'[green]✓' if ok else '[yellow]–'}[/] {name}" + ("" if ok else f" [dim]({note})[/]"))
