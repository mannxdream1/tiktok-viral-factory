"""ASS subtitle generation: karaoke-style word highlight + big hook/CTA overlays."""
from __future__ import annotations

from pathlib import Path

from config.settings import get_settings

Word = dict  # {"word": str, "start": float, "end": float}


def _ts(sec: float) -> str:
    sec = max(0.0, sec)
    h, rem = divmod(sec, 3600)
    m, s = divmod(rem, 60)
    return f"{int(h)}:{int(m):02d}:{s:05.2f}"


def _esc(text: str) -> str:
    return text.replace("\\", "\\\\").replace("{", "(").replace("}", ")").replace("\n", "\\N")


def _font_name() -> str:
    from tools.ffmpeg_tools import font_path
    p = font_path().lower()
    if "liberation" in p:
        return "Liberation Sans"
    if "arial" in p:
        return "Arial"
    return "DejaVu Sans"


def header() -> str:
    s = get_settings()
    w, h = s.video_width, s.video_height
    size = s.subtitle_font_size * 2  # ASS sizes at PlayRes; 1080-wide canvas needs larger values
    font = _font_name()
    return f"""[Script Info]
ScriptType: v4.00+
PlayResX: {w}
PlayResY: {h}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Karaoke,{font},{size},&H00FFFFFF,&H0000FFFF,&H00000000,&H64000000,1,0,0,0,100,100,0,0,1,6,2,2,80,80,{int(h * 0.28)},1
Style: Hook,{font},{int(size * 1.35)},&H00FFFFFF,&H00FFFFFF,&H00000000,&HA0000000,1,0,0,0,100,100,0,0,3,10,0,8,70,70,{int(h * 0.14)},1
Style: Overlay,{font},{int(size * 0.95)},&H0000FFFF,&H0000FFFF,&H00000000,&H96000000,1,0,0,0,100,100,0,0,3,8,0,8,70,70,{int(h * 0.14)},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""


def chunk_words(words: list[Word], max_words: int = 4, max_gap: float = 0.6) -> list[list[Word]]:
    chunks: list[list[Word]] = []
    cur: list[Word] = []
    for w in words:
        if cur and (len(cur) >= max_words or w["start"] - cur[-1]["end"] > max_gap
                    or cur[-1]["word"].rstrip().endswith((".", "!", "?", ","))):
            chunks.append(cur)
            cur = []
        cur.append(w)
    if cur:
        chunks.append(cur)
    return chunks


def karaoke_events(words: list[Word], offset: float = 0.0) -> list[str]:
    """One dialogue line per chunk; each word turns yellow (\\k) as it is spoken."""
    events = []
    chunks = chunk_words(words)
    for ci, chunk in enumerate(chunks):
        start = chunk[0]["start"] - offset
        end = chunk[-1]["end"] - offset + 0.05
        if ci + 1 < len(chunks):  # never overlap the next line (overlaps stack on screen)
            end = min(end, chunks[ci + 1][0]["start"] - offset)
        parts = []
        for i, w in enumerate(chunk):
            nxt = chunk[i + 1]["start"] if i + 1 < len(chunk) else w["end"]
            cs = max(1, int(round((nxt - w["start"]) * 100)))
            parts.append(f"{{\\k{cs}}}{_esc(w['word'].strip().upper())}")
        events.append(f"Dialogue: 1,{_ts(start)},{_ts(end)},Karaoke,,0,0,0,,{' '.join(parts)}")
    return events


def overlay_event(text: str, start: float, end: float, style: str = "Overlay") -> str:
    pop = "{\\fscx80\\fscy80\\t(0,150,\\fscx100\\fscy100)}"
    return f"Dialogue: 2,{_ts(start)},{_ts(end)},{style},,0,0,0,,{pop}{_esc(text)}"


def write_ass(path: str | Path, words: list[Word], overlays: list[tuple[str, float, float, str]] | None = None,
              offset: float = 0.0) -> Path:
    lines = [header()] + karaoke_events(words, offset)
    for text, s, e, style in overlays or []:
        if text.strip():
            lines.append(overlay_event(text, s, e, style))
    Path(path).write_text("\n".join(lines) + "\n", encoding="utf-8")
    return Path(path)


def even_word_timings(text: str, total: float, start: float = 0.0) -> list[Word]:
    """Spread words across a duration, weighted by length (fallback when no real timestamps)."""
    tokens = text.split()
    if not tokens:
        return []
    weights = [max(2, len(t)) for t in tokens]
    unit = total / sum(weights)
    out, t = [], start
    for tok, wgt in zip(tokens, weights):
        out.append({"word": tok, "start": round(t, 3), "end": round(t + wgt * unit, 3)})
        t += wgt * unit
    return out
