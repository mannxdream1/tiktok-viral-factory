"""Clipping agent: pick 15-60s viral moments from a timestamped transcript."""
from __future__ import annotations

import re

from pydantic import BaseModel, Field

from utils.llm import ask_structured


class ClipPick(BaseModel):
    start: float
    end: float
    hook_text: str = Field(description="max 7 words, shown in the first 3 seconds")
    reason: str = ""
    score: float = Field(default=0.5, description="0-1 virality estimate")


class ClipPlan(BaseModel):
    clips: list[ClipPick]


SYSTEM = ("You are a short-form video editor. From the timestamped transcript, pick self-contained moments "
          "(15-60s) with a strong opening line: emotion, a bold or controversial claim, humor, or an 'aha' insight. "
          "Start and end on sentence boundaries. Write hook_text in the transcript's language. No overlaps.")

HOOK_WORDS = re.compile(r"\b(secret|rahasia|never|jangan|mistake|salah|why|kenapa|how|cara|truth|"
                        r"actually|sebenarnya|stop|best|worst|nobody|crazy|gila)\b|[!?]", re.I)


def _windows(segments: list[dict], min_len: float, max_len: float):
    for i in range(len(segments)):
        j = i
        while j < len(segments) and segments[j]["end"] - segments[i]["start"] < max_len:
            if segments[j]["end"] - segments[i]["start"] >= min_len:
                yield i, j
            j += 1


def heuristic(segments: list[dict], count: int, min_len: float, max_len: float) -> list[ClipPick]:
    scored = []
    for i, j in _windows(segments, min_len, max_len):
        text = " ".join(s["text"] for s in segments[i:j + 1])
        dur = segments[j]["end"] - segments[i]["start"]
        density = len(text.split()) / dur  # talky beats silent
        opener = len(HOOK_WORDS.findall(segments[i]["text"])) * 2
        score = opener + len(HOOK_WORDS.findall(text)) * 0.5 + density
        scored.append((score, i, j))
    picks: list[ClipPick] = []
    for score, i, j in sorted(scored, reverse=True):
        s, e = segments[i]["start"], segments[j]["end"]
        if any(not (e <= p.start or s >= p.end) for p in picks):
            continue
        hook = " ".join(segments[i]["text"].split()[:7])
        picks.append(ClipPick(start=s, end=e, hook_text=hook, reason="heuristic", score=round(score, 2)))
        if len(picks) >= count:
            break
    return sorted(picks, key=lambda p: p.start)


def pick_clips(segments: list[dict], count: int = 3, min_len: float = 15, max_len: float = 60) -> list[ClipPick]:
    if not segments:
        return []
    total = segments[-1]["end"]
    if total <= max_len:  # short source: one clip of the whole thing
        return [ClipPick(start=segments[0]["start"], end=total,
                         hook_text=" ".join(segments[0]["text"].split()[:7]), reason="short source")]
    transcript = "\n".join(f"[{s['start']:.1f}-{s['end']:.1f}] {s['text']}" for s in segments)
    plan = ask_structured(SYSTEM, f"Pick up to {count} clips.\n{transcript[:60000]}", ClipPlan)
    if plan and plan.clips:
        good = [c for c in plan.clips if min_len * 0.8 <= c.end - c.start <= max_len * 1.1 and c.end <= total + 1]
        if good:
            return sorted(good, key=lambda c: -c.score)[:count]
    return heuristic(segments, count, min_len, max_len)
