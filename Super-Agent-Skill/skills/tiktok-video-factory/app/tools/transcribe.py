"""Local transcription with faster-whisper (word-level timestamps)."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from config.settings import get_settings


@lru_cache(maxsize=1)
def _model():
    from faster_whisper import WhisperModel
    s = get_settings()
    if s.whisper_use_gpu:
        return WhisperModel(s.whisper_model, device="cuda", compute_type="float16")
    return WhisperModel(s.whisper_model, device="cpu", compute_type="int8")


def transcribe(audio_path: str | Path, language: str | None = None) -> tuple[list[dict], list[dict], str]:
    """Return (segments, words, detected_language). Segments: {start,end,text}; words: {word,start,end}."""
    segments_iter, info = _model().transcribe(str(audio_path), language=language, word_timestamps=True,
                                              vad_filter=True)
    segments, words = [], []
    for seg in segments_iter:
        segments.append({"start": seg.start, "end": seg.end, "text": seg.text.strip()})
        for w in seg.words or []:
            words.append({"word": w.word.strip(), "start": w.start, "end": w.end})
    return segments, words, info.language
