"""Reel looks: caption styles, title placement per layout, and colour emoji that pop in with the captions.

Caption styles   bold    big white word-by-word captions, the spoken word turns yellow (the TikTok classic)
                 boxed   white words on a black box, spoken word in yellow
                 cinema  calm sentence-case subtitles, no colour change (film-subtitle look; best with layout movie)
                 neon    white words with a cyan glow, spoken word in pink
Emoji            a keyword-matched colour emoji above the caption line (drawn from Noto Color Emoji, because the
                 subtitle renderer can only draw emoji in black and white)
Title            crop / blur: big hook for the first seconds near the top. movie: the title stays in the black band
                 above the picture for the whole reel; *words in stars* (or the two strongest words) turn yellow.
"""
from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path

from config.settings import get_settings
from tools.subtitles import _esc, _font_name, _ts, chunk_words

STYLES = ("bold", "boxed", "cinema", "neon")
YELLOW, WHITE, PINK = "&H0000E6FF", "&H00FFFFFF", "&H00C46FFF"
STOP = set("a an the and or but so of to in on at for with is are was were be been it this that these those you your i me my we our "
           "they them he she his her its as by from up down out just really very what how why when where who will can do does did not "
           "no yes if then than there here about into over like looks look".split())

# keyword -> emoji (checked against each caption line; the first match wins)
EMOJI = [
    (r"money|cash|dollar|rich|pay|paid|price|cost|profit|earn|salary|rupee", "💰"), (r"sell|sales|sold|deal|close|pitch|client|customer|buy", "🤝"),
    (r"fire|hot|lit|crazy|insane|wild", "🔥"), (r"love|heart|crush|romance", "❤️"), (r"laugh|funny|joke|lol|haha|hilarious", "😂"),
    (r"think|idea|smart|genius|brain|clever|strategy|plan", "🧠"), (r"secret|hidden|nobody|truth|reveal", "🤫"), (r"win|won|best|champion|top|victory|first", "🏆"),
    (r"lose|lost|fail|failed|mistake|wrong|broke", "💔"), (r"time|minute|hour|clock|late|wait|today|tonight", "⏰"), (r"phone|call|text|message", "📱"),
    (r"work|job|boss|office|business|company|career", "💼"), (r"grow|growth|up|more|increase|rise|scale", "📈"), (r"shock|surprise|wow|omg|unbelievable|what", "😱"),
    (r"angry|mad|hate|fight|war|rage", "😤"), (r"sad|cry|tears|hurt|pain", "😢"), (r"happy|joy|smile|glad|great", "😄"), (r"food|eat|hungry|pizza|cook|dinner", "🍕"),
    (r"car|drive|road|fast|speed", "🏎️"), (r"house|home|room", "🏠"), (r"school|learn|study|teach|lesson|class", "📚"), (r"music|song|sing|dance", "🎵"),
    (r"sleep|bed|night|dream|tired", "😴"), (r"kid|baby|child|family|mom|dad|mother|father", "👪"), (r"friend|together|team|we", "🤜"),
    (r"pen|write|sign|contract|paper", "🖊️"), (r"look|see|watch|eye|notice", "👀"), (r"stop|never|no|don't|cant|can't|won't", "🚫"), (r"yes|right|exactly|correct|true|agree", "✅"),
    (r"question|why|how|ask|wonder", "🤔"), (r"power|strong|boss|king|queen|lead", "👑"), (r"start|begin|go|launch|now", "🚀"), (r"health|gym|fit|body|run", "💪"),
    (r"world|global|country|travel|trip", "🌍"), (r"god|pray|faith|bless", "🙏"), (r"star|famous|celebrity|movie|film", "⭐"),
]
_EMOJI_RE = [(re.compile(rf"\b(?:{p})\b", re.I), e) for p, e in EMOJI]


def emoji_for(text: str) -> str | None:
    for rx, e in _EMOJI_RE:
        if rx.search(text):
            return e
    return None


def _band(layout: str) -> tuple[int, int]:
    """(top, bottom) of the picture band on the 9:16 canvas for the movie layout."""
    s = get_settings()
    w, h = s.video_width, s.video_height
    ph = round(w * 9 / 16 / 2) * 2
    top = (h - ph) // 2
    return top, top + ph


def header(layout: str = "crop", style: str = "bold") -> str:
    s = get_settings()
    w, h = s.video_width, s.video_height
    base = s.subtitle_font_size * 2
    font = _font_name()
    if layout == "movie":
        top, bot = _band(layout)
        cap_align, cap_mv = 8, bot + 48                 # captions just under the picture
        hook_align, hook_mv = 2, h - top + 56           # title sits at the foot of the top band
        cap_size = int(base * (0.78 if style == "cinema" else 0.9))
    else:
        cap_align, cap_mv = 2, int(h * 0.28)
        hook_align, hook_mv = 8, int(h * 0.14)
        cap_size = int(base * (0.8 if style == "cinema" else 1.0))
    look = {  # Primary, Secondary(karaoke fill), Outline, Back, BorderStyle, Outline, Shadow
        "bold": (WHITE, YELLOW, "&H00000000", "&H64000000", 1, 6, 2),
        "boxed": (WHITE, YELLOW, "&H00000000", "&H20000000", 3, 14, 0),
        "cinema": (WHITE, WHITE, "&H00000000", "&H80000000", 1, 3, 1),
        "neon": (WHITE, PINK, "&H00FFD03F", "&H00000000", 1, 5, 0),
    }[style if style in STYLES else "bold"]
    hook_size = int(base * (1.05 if layout == "movie" else 1.35))
    hook_border = (1, 5, 2) if layout == "movie" else (3, 10, 0)
    return f"""[Script Info]
ScriptType: v4.00+
PlayResX: {w}
PlayResY: {h}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Karaoke,{font},{cap_size},{look[0]},{look[1]},{look[2]},{look[3]},{0 if style == "cinema" else 1},0,0,0,100,100,0,0,{look[4]},{look[5]},{look[6]},{cap_align},80,80,{cap_mv},1
Style: Hook,{font},{hook_size},&H00FFFFFF,&H00FFFFFF,&H00000000,&HA0000000,1,0,0,0,100,100,0,0,{hook_border[0]},{hook_border[1]},{hook_border[2]},{hook_align},70,70,{hook_mv},1
Style: Overlay,{font},{int(base * 0.95)},&H0000FFFF,&H0000FFFF,&H00000000,&H96000000,1,0,0,0,100,100,0,0,3,8,0,8,70,70,{int(h * 0.14)},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""


def title_markup(text: str) -> str:
    """Title with the key words in yellow: *marked words*, else the two strongest (longest non-filler) words."""
    if "*" in text:
        return re.sub(r"\*([^*]+)\*", lambda m: "{\\c" + YELLOW + "&}" + _esc(m.group(1)) + "{\\c" + WHITE + "&}", _esc_keep_stars(text))
    words = text.split()
    cands = sorted({re.sub(r"[^\w'-]", "", x).lower() for x in words if re.sub(r"[^\w'-]", "", x).lower() not in STOP and len(re.sub(r"\W", "", x)) > 3}, key=len, reverse=True)[:2]
    out = []
    for x in words:
        k = re.sub(r"[^\w'-]", "", x).lower()
        out.append("{\\c" + YELLOW + "&}" + _esc(x) + "{\\c" + WHITE + "&}" if k in cands else _esc(x))
    return " ".join(out)


def _esc_keep_stars(t: str) -> str:
    return t.replace("\\", "\\\\").replace("{", "(").replace("}", ")").replace("\n", "\\N")


def caption_events(words: list[dict], style: str) -> tuple[list[str], list[tuple[float, float, str]]]:
    """Caption lines, plus (start, end, text) of each line for emoji timing."""
    ev, lines = [], []
    chunks = chunk_words(words, max_words=6 if style == "cinema" else 4)
    for ci, ch in enumerate(chunks):
        a, b = ch[0]["start"], ch[-1]["end"] + 0.05
        if ci + 1 < len(chunks):
            b = min(b, chunks[ci + 1][0]["start"])
        txt = " ".join(w["word"].strip() for w in ch)
        lines.append((a, b, txt))
        if style == "cinema":
            ev.append(f"Dialogue: 1,{_ts(a)},{_ts(b)},Karaoke,,0,0,0,,{_esc(txt)}")
            continue
        parts = []
        for i, w in enumerate(ch):
            nxt = ch[i + 1]["start"] if i + 1 < len(ch) else w["end"]
            parts.append(f"{{\\k{max(1, int(round((nxt - w['start']) * 100)))}}}{_esc(w['word'].strip().upper())}")
        pop = "{\\fscx92\\fscy92\\t(0,90,\\fscx100\\fscy100)}"
        ev.append(f"Dialogue: 1,{_ts(a)},{_ts(b)},Karaoke,,0,0,0,,{pop}{' '.join(parts)}")
    return ev, lines


def write_reel_ass(path: str | Path, words: list[dict], dur: float, hook: str = "", cta: str = "", layout: str = "crop",
                   style: str = "bold") -> tuple[Path, list[tuple[float, float, str]]]:
    lines = [header(layout, style)]
    ev, caps = caption_events(words, style)
    lines += ev
    if hook.strip():
        if layout == "movie":   # the title stays for the whole reel
            lines.append(f"Dialogue: 2,{_ts(0)},{_ts(dur)},Hook,,0,0,0,,{title_markup(hook)}")
        else:
            lines.append(f"Dialogue: 2,{_ts(0)},{_ts(min(2.5, dur))},Hook,,0,0,0,,{{\\fscx80\\fscy80\\t(0,150,\\fscx100\\fscy100)}}{_esc(hook.replace('*', ''))}")
    if cta.strip():
        lines.append(f"Dialogue: 2,{_ts(max(0.0, dur - 3.0))},{_ts(dur)},Overlay,,0,0,0,,{_esc(cta)}")
    Path(path).write_text("\n".join(lines) + "\n", encoding="utf-8")
    return Path(path), caps


# ---------- colour emoji ----------
def _emoji_font() -> str | None:
    for p in ("/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf", "/System/Library/Fonts/Apple Color Emoji.ttc",
              "C:/Windows/Fonts/seguiemj.ttf", "/usr/share/fonts/noto-color-emoji/NotoColorEmoji.ttf"):
        if Path(p).exists():
            return p
    return None


@lru_cache(maxsize=64)
def emoji_png(emoji: str, size: int, out_dir: str) -> str | None:
    """A transparent PNG of one colour emoji (None if no colour emoji font is installed)."""
    font = _emoji_font()
    if not font:
        return None
    from PIL import Image, ImageDraw, ImageFont
    try:
        f = ImageFont.truetype(font, 109)  # Noto Color Emoji is a bitmap font with one size
    except OSError:
        f = ImageFont.truetype(font, 96)
    im = Image.new("RGBA", (160, 160), (0, 0, 0, 0))
    ImageDraw.Draw(im).text((80, 80), emoji, font=f, embedded_color=True, anchor="mm")
    bb = im.getbbox()
    if not bb:
        return None
    im = im.crop(bb).resize((size, size), Image.LANCZOS)
    p = Path(out_dir) / f"emoji_{ord(emoji[0]):x}_{size}.png"
    im.save(p)
    return str(p)


def emoji_overlays(caps: list[tuple[float, float, str]], layout: str, out_dir: Path, size: int = 150,
                   every: int = 1, dur: float | None = None, gap: float = 3.0) -> list[tuple[str, float, float, int, int]]:
    """(png, start, end, x, y) for caption lines with a matching emoji; never the same emoji twice in a row,
    and at most one every `gap` seconds so emoji stay an accent, not noise."""
    s = get_settings()
    w, h = s.video_width, s.video_height
    if layout == "movie":
        y = _band(layout)[1] + 48 + 150   # under the caption line in the bottom band
    else:
        y = h - int(h * 0.28) - int(s.subtitle_font_size * 2 * 2.5) - size - 24   # above the caption (room for 2 lines)
    out, last, n = [], None, 0
    for a, b, txt in caps:
        if dur is not None:
            if a >= dur - 0.2:
                break
            b = min(b, dur)
        e = emoji_for(txt)
        if not e or e == last or b - a < 0.35 or (out and a - out[-1][2] < gap):
            last = e or last
            continue
        n += 1
        if n % every:
            continue
        png = emoji_png(e, size, str(out_dir))
        if png:
            out.append((png, a, b, (w - size) // 2, y))
        last = e
    return out
