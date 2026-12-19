"""Clipping agent: find viral moments in a timestamped transcript.

Rules (from the studio's clipping playbook):
- Length follows content type; never pad a clip to reach a length. Shortest complete idea wins.
- Structure: hook in the first 1-2 s, main content, payoff/conclusion in the last 2-5 s.
- Test three tiers: short 15-20 s, medium 25-35 s, long 45-60 s.
"""
from __future__ import annotations

import json
import re
from enum import Enum
from pathlib import Path

from pydantic import BaseModel, Field

from utils.llm import ask_structured


class ClipType(str, Enum):
    FUNNY = "funny"                 # funny moment / reaction
    QUOTE = "quote"                 # strong quote / motivational
    PODCAST = "podcast"             # podcast / interview exchange
    EDUCATIONAL = "educational"     # tip / how-to
    STORY = "story"                 # storytelling / emotional
    PROMO = "promo"                 # product / service
    KIDS = "kids"                   # baby / cartoon / character
    TREND = "trend"                 # high-energy trend / meme
    GENERAL = "general"


LENGTHS: dict[ClipType, tuple[float, float]] = {
    ClipType.FUNNY: (10, 25), ClipType.QUOTE: (15, 30), ClipType.PODCAST: (30, 60),
    ClipType.EDUCATIONAL: (20, 45), ClipType.STORY: (30, 60), ClipType.PROMO: (15, 30),
    ClipType.KIDS: (15, 40), ClipType.TREND: (7, 20), ClipType.GENERAL: (25, 35),
}
TIERS = {"short": (15, 20), "medium": (25, 35), "long": (45, 60)}


def tier_of(seconds: float) -> str:
    if seconds < 22.5:
        return "short"
    if seconds < 40:
        return "medium"
    return "long"


class ClipPick(BaseModel):
    start: float = Field(description="start time (s) - must be the hook line, not an intro")
    end: float = Field(description="end time (s) - after the payoff/punchline/conclusion")
    content_type: ClipType = ClipType.GENERAL
    title: str = Field(default="", description="short working title for the clip")
    hook_text: str = Field(default="", description="on-screen hook, max 7 words, in the transcript's language")
    payoff: str = Field(default="", description="what the last seconds deliver")
    reason: str = ""
    score: float = Field(default=0.5, description="0-1 virality estimate")
    cold_open: list[float] | None = Field(default=None, description="optional [start,end] of a 1-3 s teaser line "
                                          "inside the clip to show first")
    layout: str | None = Field(default=None, description="smart | crop | movie | blur (default: the run's layout)")
    pan: str | float | None = Field(default=None, description="crop position: auto | left | center | right | 0..1")
    caption: str | None = Field(default=None, description="bold | boxed | cinema | neon")
    emoji: bool | None = Field(default=None, description="colour emoji with the captions")

    @property
    def duration(self) -> float:
        return self.end - self.start


class ClipPlan(BaseModel):
    clips: list[ClipPick]


SYSTEM = """You are a senior short-form editor. From the timestamped transcript chunk, pick self-contained viral moments.
Classify each as one of: funny (10-25s), quote (15-30s), podcast (30-60s), educational (20-45s), story (30-60s),
promo (15-30s), kids (15-40s), trend (7-20s). Respect that type's length range.
- start = the most interesting line itself (no greetings, no "so", no setup the viewer doesn't need).
- end = right after the payoff: punchline, conclusion, reaction or answer. Never end mid-thought.
- Use the shortest length that delivers the complete idea. Do not pad.
- Mix lengths: some 15-20s, most 25-35s, some 45-60s when the content earns it.
- hook_text: max 7 words, in the transcript's language, creates curiosity without lying.
- No overlapping clips. Skip ads, sponsor reads, dead air, and anything that needs earlier context to make sense."""

HOOK_WORDS = re.compile(r"\b(secret|rahasia|never|jangan|mistake|salah|why|kenapa|how|cara|truth|actually|sebenarnya|"
                        r"stop|best|worst|nobody|crazy|gila|insane|biggest|problem|lesson|learned|wrong|real|"
                        r"kabhi|sach|galti|kyun|kaise|sabse)\b|[!?]", re.I)
FUNNY = re.compile(r"\b(haha+|lol|laugh|funny|joke|crazy|wait what)\b|\(laughs?\)|\[laughter\]", re.I)


def _windows(segments: list[dict], lo: float, hi: float):
    for i in range(len(segments)):
        j = i
        while j < len(segments) and segments[j]["end"] - segments[i]["start"] <= hi:
            if segments[j]["end"] - segments[i]["start"] >= lo:
                yield i, j
            j += 1


def _overlaps(s: float, e: float, picks: list[ClipPick], gap: float = 2.0) -> bool:
    return any(s < p.end + gap and e > p.start - gap for p in picks)


def heuristic(segments: list[dict], count: int, min_len: float = 7, max_len: float = 60) -> list[ClipPick]:
    """No-LLM fallback: score windows in all three tiers; strong opener + density + payoff punctuation."""
    scored = []
    for tier, (lo, hi) in TIERS.items():
        lo, hi = max(lo, min_len), min(hi, max_len)
        if lo > hi:
            continue
        for i, j in _windows(segments, lo, hi):
            text = " ".join(s["text"] for s in segments[i:j + 1])
            dur = segments[j]["end"] - segments[i]["start"]
            opener = len(HOOK_WORDS.findall(segments[i]["text"])) * 2.0 + len(FUNNY.findall(segments[i]["text"]))
            density = len(text.split()) / dur
            ending = 0.6 if segments[j]["text"].rstrip().endswith((".", "!", "?")) else -0.5
            score = opener + 0.4 * len(HOOK_WORDS.findall(text)) + density + ending
            ctype = ClipType.FUNNY if FUNNY.search(text) and dur <= 25 else ClipType.GENERAL
            scored.append((score, i, j, ctype))
    picks: list[ClipPick] = []
    tier_counts = {t: 0 for t in TIERS}
    quota = {"short": max(1, round(count * 0.3)), "medium": max(1, round(count * 0.45)), "long": max(1, round(count * 0.25))}
    for relax in (False, True):  # first honor the tier mix, then fill remaining slots with the best left
        for score, i, j, ctype in sorted(scored, key=lambda x: -x[0]):
            if len(picks) >= count:
                break
            s, e = segments[i]["start"], segments[j]["end"]
            t = tier_of(e - s)
            if (not relax and tier_counts[t] >= quota[t]) or _overlaps(s, e, picks):
                continue
            picks.append(ClipPick(start=s, end=e, content_type=ctype, hook_text=" ".join(segments[i]["text"].split()[:7]),
                                  title=" ".join(segments[i]["text"].split()[:8]), reason="heuristic",
                                  score=round(score, 2)))
            tier_counts[t] += 1
    return sorted(picks, key=lambda p: -p.score)


def _valid(c: ClipPick, total: float, slack: float = 0.2) -> bool:
    lo, hi = LENGTHS[c.content_type]
    return lo * (1 - slack) <= c.duration <= hi * (1 + slack) and 0 <= c.start < c.end <= total + 1


def _chunks(segments: list[dict], minutes: float = 15.0):
    cur, start = [], None
    for s in segments:
        start = s["start"] if start is None else start
        cur.append(s)
        if s["end"] - start >= minutes * 60:
            yield cur
            cur, start = [], None
    if cur:
        yield cur


def pick_clips(segments: list[dict], count: int = 3, min_len: float = 7, max_len: float = 60) -> list[ClipPick]:
    """LLM picks per 15-minute chunk (so multi-hour lives work), validated, de-overlapped, ranked; heuristic fallback."""
    if not segments:
        return []
    total = segments[-1]["end"]
    if total <= max_len:
        return [ClipPick(start=segments[0]["start"], end=total, hook_text=" ".join(segments[0]["text"].split()[:7]),
                         reason="short source")]
    chunks = list(_chunks(segments))
    per_chunk = max(2, -(-count * 2 // len(chunks)))  # ask for ~2x what we need, then rank
    candidates: list[ClipPick] = []
    for ch in chunks:
        transcript = "\n".join(f"[{s['start']:.1f}-{s['end']:.1f}] {s['text']}" for s in ch)
        plan = ask_structured(SYSTEM, f"Pick up to {per_chunk} clips.\n{transcript}", ClipPlan)
        if plan is None:
            candidates = []
            break
        candidates += [c for c in plan.clips if _valid(c, total) and min_len <= c.duration <= max_len * 1.1]
    if not candidates:
        return heuristic(segments, count, min_len, max_len)
    picks: list[ClipPick] = []
    for c in sorted(candidates, key=lambda c: -c.score):
        if len(picks) >= count:
            break
        if not _overlaps(c.start, c.end, picks):
            picks.append(c)
    return picks


def load_plan(path: Path, total: float) -> list[ClipPick]:
    """A plan written by hand or by Claude: {"clips": [ClipPick, ...]} - validated against type lengths."""
    plan = ClipPlan.model_validate(json.loads(Path(path).read_text(encoding="utf-8")))
    good, bad = [], []
    for c in plan.clips:
        (good if 0 <= c.start < c.end <= total + 1 else bad).append(c)
    if bad:
        raise ValueError(f"{len(bad)} clips have times outside the video (0-{total:.0f}s): "
                         + ", ".join(f"{c.start}-{c.end}" for c in bad[:5]))
    return good


def tighten(words: list[dict], start: float, end: float, max_pause: float = 0.45,
            fillers: frozenset[str] = frozenset({"um", "uh", "umm", "uhh", "erm", "hmm", "mm", "uhm", "ah"})
            ) -> list[tuple[float, float]]:
    """Keep-ranges inside [start, end] with filler words and pauses > max_pause removed (jump cuts)."""
    ws = [w for w in words if start <= w["start"] < end
          and re.sub(r"[^\w]", "", w["word"].lower()) not in fillers]
    if not ws:
        return [(start, end)]
    ranges: list[list[float]] = []
    pad = 0.08
    for w in ws:
        s, e = max(start, w["start"] - pad), min(end, w["end"] + pad)
        if ranges and s - ranges[-1][1] <= max_pause:
            ranges[-1][1] = max(ranges[-1][1], e)
        else:
            ranges.append([s, e])
    ranges[-1][1] = min(end, ranges[-1][1] + 0.4)  # let the payoff breathe
    return [(round(a, 3), round(b, 3)) for a, b in ranges if b - a > 0.15]


def remap_words(words: list[dict], ranges: list[tuple[float, float]]) -> list[dict]:
    """Shift word timings onto the tightened timeline (0 = clip start)."""
    out, offset = [], 0.0
    for a, b in ranges:
        for w in words:
            if a <= w["start"] < b:
                out.append({"word": w["word"], "start": round(w["start"] - a + offset, 3),
                            "end": round(min(w["end"], b) - a + offset, 3)})
        offset += b - a
    return out
