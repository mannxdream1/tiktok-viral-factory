"""Voiceover: ElevenLabs with word timestamps; silent placeholder track when no key is set."""
from __future__ import annotations

import base64
import logging
from pathlib import Path

from config.settings import get_settings
from tools import ffmpeg_tools
from tools.subtitles import even_word_timings

log = logging.getLogger(__name__)
ELEVENLABS_USD_PER_1K_CHARS = 0.30  # approx. Creator-tier rate, used for cost tracking only


def _chars_to_words(chars: list[str], starts: list[float], ends: list[float]) -> list[dict]:
    words, cur, ws, we = [], "", None, 0.0
    for c, s, e in zip(chars, starts, ends):
        if c.isspace():
            if cur:
                words.append({"word": cur, "start": ws, "end": we})
            cur, ws = "", None
            continue
        if ws is None:
            ws = s
        cur += c
        we = e
    if cur:
        words.append({"word": cur, "start": ws, "end": we})
    return words


def synthesize(text: str, out_path: Path, words_per_sec: float = 2.6) -> tuple[Path, list[dict], float, bool]:
    """Return (audio_path, word_timings, cost_usd, is_real_voice)."""
    s = get_settings()
    if s.has_elevenlabs:
        try:
            from elevenlabs.client import ElevenLabs
            client = ElevenLabs(api_key=s.elevenlabs_api_key)
            resp = client.text_to_speech.convert_with_timestamps(
                voice_id=s.elevenlabs_voice_id, text=text, model_id=s.elevenlabs_model)
            out_path.write_bytes(base64.b64decode(resp.audio_base_64))
            al = resp.alignment
            words = _chars_to_words(al.characters, al.character_start_times_seconds,
                                    al.character_end_times_seconds) if al else []
            if not words:
                words = even_word_timings(text, ffmpeg_tools.probe_duration(out_path))
            return out_path, words, len(text) / 1000 * ELEVENLABS_USD_PER_1K_CHARS, True
        except Exception as e:  # noqa: BLE001 - fall back to a silent preview track
            log.warning("ElevenLabs failed, using silent preview track: %s", e)
    duration = max(2.0, len(text.split()) / words_per_sec)
    ffmpeg_tools.silent_audio(out_path, duration)
    return out_path, even_word_timings(text, duration), 0.0, False
