import os
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


@pytest.fixture(autouse=True)
def offline_env(tmp_path, monkeypatch):
    """Every test runs offline (no API keys) with output in a temp dir."""
    monkeypatch.chdir(ROOT)
    for k in ["OPENAI_API_KEY", "ELEVENLABS_API_KEY", "PIXABAY_API_KEY", "PEXELS_API_KEY", "FAL_KEY",
              "TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET", "MCP_SERVERS"]:
        monkeypatch.setenv(k, "")
    monkeypatch.setenv("OUTPUT_DIR", str(tmp_path / "output"))
    from config.settings import get_settings
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


FAKE_SEGMENTS = [
    {"start": 0.0, "end": 6.0, "text": "Welcome back to the channel everyone."},
    {"start": 6.0, "end": 14.0, "text": "Today we talk about sleep and productivity."},
    {"start": 14.0, "end": 22.0, "text": "Here is the secret nobody tells you: stop checking your phone!"},
    {"start": 22.0, "end": 30.0, "text": "Why? Because your brain needs real downtime to recover."},
    {"start": 30.0, "end": 38.0, "text": "I tried this for thirty days and the results were crazy."},
    {"start": 38.0, "end": 46.0, "text": "My focus doubled and I fell asleep faster every night."},
    {"start": 46.0, "end": 54.0, "text": "Anyway, thanks for watching and see you next time."},
]


def fake_words(segments):
    from tools.subtitles import even_word_timings
    out = []
    for s in segments:
        out += even_word_timings(s["text"], s["end"] - s["start"], s["start"])
    return out


@pytest.fixture
def sample_video(tmp_path):
    from tools import ffmpeg_tools
    dst = tmp_path / "landscape.mp4"
    ffmpeg_tools.run(["-f", "lavfi", "-i", "testsrc=size=1280x720:rate=30:duration=54",
                      "-f", "lavfi", "-i", "sine=frequency=440:duration=54",
                      "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-shortest", str(dst)])
    return dst
