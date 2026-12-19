"""Vertical (9:16) framing for clips cut from wide videos.

Layouts
  crop   fill the 9:16 frame by cropping the wide picture; the crop window points at the subject:
         pan "auto" finds the camera cuts and, in each shot, the main face (frontal or profile) and keeps it in frame;
         "left" / "center" / "right" or a number 0..1 fixes the window (0 = left edge, 1 = right edge).
  movie  the whole wide picture across the middle on black, with the title in the top band and captions in the
         bottom band (the "movie scene edit" look of edit channels).
  blur   the whole wide picture over a blurred, darkened copy of itself.

Shot-by-shot framing never drifts inside a shot (no wobble); it changes only at camera cuts, like a human editor.
"""
from __future__ import annotations

import subprocess
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from config.settings import get_settings

POS = {"left": 0.0, "centre": 0.5, "center": 0.5, "middle": 0.5, "right": 1.0}
LAYOUTS = ("smart", "crop", "movie", "blur")


@dataclass
class Shot:
    start: float  # seconds from the clip start
    end: float
    x: float      # subject centre as a share of the source width (0..1)
    faces: int    # frames in the shot where a face was found


def parse_pan(v: str | float | None) -> str | float:
    """'auto', or a crop position 0..1 ('left' 0, 'center' 0.5, 'right' 1, or a number)."""
    if v is None or v == "":
        return 0.5
    if isinstance(v, (int, float)):
        return min(1.0, max(0.0, float(v)))
    s = str(v).strip().lower()
    if s == "auto":
        return "auto"
    if s in POS:
        return POS[s]
    try:
        f = float(s.rstrip("%"))
        return min(1.0, max(0.0, f / 100 if s.endswith("%") or f > 1 else f))
    except ValueError:
        raise ValueError(f"pan must be auto, left, center, right or 0..1, not {v!r}") from None


def probe_size(src: str | Path) -> tuple[int, int]:
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:stream_side_data=rotation",
                          "-of", "csv=p=0", str(src)], capture_output=True, text=True).stdout.strip().splitlines()
    w, h = (int(x) for x in out[0].split(",")[:2])
    rot = next((abs(int(float(x))) for line in out[1:] for x in line.split(",") if x.strip().lstrip("-").replace(".", "").isdigit()), 0)
    return (h, w) if rot in (90, 270) else (w, h)


def _frames(src: str | Path, start: float, dur: float, fps: float, width: int) -> tuple[np.ndarray, int, int]:
    sw, sh = probe_size(src)
    h = max(2, int(round(sh * width / sw / 2)) * 2)
    p = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{start:.3f}", "-t", f"{dur:.3f}", "-i", str(src),
                        "-vf", f"fps={fps},scale={width}:{h},format=gray", "-f", "rawvideo", "-"], capture_output=True)
    buf = np.frombuffer(p.stdout, np.uint8)
    n = buf.size // (width * h)
    return buf[: n * width * h].reshape(n, h, width), width, h


def _detectors():
    import cv2  # opencv-python-headless (4.x ships the face models)
    d = cv2.data.haarcascades
    return cv2, cv2.CascadeClassifier(d + "haarcascade_frontalface_default.xml"), cv2.CascadeClassifier(d + "haarcascade_profileface.xml")


def _main_face(cv2, front, prof, img: np.ndarray) -> tuple[float, float] | None:
    """Centre x (0..1) and size of the biggest face; profile faces looking either way count too."""
    h, w = img.shape
    eq = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(img)   # local contrast: dark scenes, flat backgrounds
    mn = (max(18, h // 18), max(18, h // 18))
    found = [(x + fw / 2, fw * fh) for (x, y, fw, fh) in front.detectMultiScale(eq, 1.06, 4, minSize=mn)]
    found += [(x + fw / 2, fw * fh * 0.9) for (x, y, fw, fh) in prof.detectMultiScale(eq, 1.06, 5, minSize=mn)]
    flip = eq[:, ::-1].copy()
    found += [(w - (x + fw / 2), fw * fh * 0.9) for (x, y, fw, fh) in prof.detectMultiScale(flip, 1.06, 5, minSize=mn)]
    if not found:
        return None
    cx, area = max(found, key=lambda f: f[1])
    return cx / w, area


def analyze(src: str | Path, start: float, end: float, fps: float = 4.0, width: int = 640,
            cut_threshold: float = 14.0) -> list[Shot]:
    """Split [start, end] into shots at camera cuts and find where the subject is in each one."""
    dur = max(0.1, end - start)
    frames, w, h = _frames(src, start, dur, fps, width)
    if not len(frames):
        return [Shot(0.0, dur, 0.5, 0)]
    cv2, front, prof = _detectors()
    small = np.stack([cv2.resize(f, (32, 18), interpolation=cv2.INTER_AREA).astype(np.int16) for f in frames])
    cuts = [0] + [i for i in range(1, len(frames)) if np.abs(small[i] - small[i - 1]).mean() > cut_threshold] + [len(frames)]
    shots: list[Shot] = []
    for a, b in zip(cuts, cuts[1:]):
        xs = []
        for i in range(a, b):
            f = _main_face(cv2, front, prof, frames[i])
            if f:
                xs.append(f[0])
        if xs:
            x = float(np.median(xs))
        else:  # no face: aim at where things move, else the middle
            seg = frames[a:b].astype(np.int16)
            if len(seg) > 1:
                mot = np.abs(np.diff(seg, axis=0)).sum(axis=(0, 1)).astype(float)
                x = float((mot * np.arange(w)).sum() / mot.sum() / w) if mot.sum() > w * 40 else 0.5
            else:
                x = 0.5
        shots.append(Shot(a / fps, min(dur, b / fps), x, len(xs)))
    # very short shots (flashes, a cut detected twice) borrow the neighbour's framing
    merged: list[Shot] = []
    for s in shots:
        if merged and (s.end - s.start) < 0.6:
            merged[-1].end = s.end
        else:
            merged.append(s)
    merged[-1].end = dur
    return merged


def _clamp_expr(x: float) -> str:
    return f"max(0,min(iw-ow,{x:.4f}*iw-ow/2))"


def crop_filter(src: str | Path, pan: str | float = 0.5, shots: list[Shot] | None = None) -> str:
    """ffmpeg filter that makes the 1080x1920 crop. With shots, the window jumps to each shot's subject at its cut."""
    s = get_settings()
    w, h, fps = s.video_width, s.video_height, s.video_fps
    sw, sh = probe_size(src)
    tail = f"scale={w}:{h},setsar=1,fps={fps},format=yuv420p"
    if sw / sh <= w / h + 0.01:  # already vertical: cover and centre
        return f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1,fps={fps},format=yuv420p"
    if shots:
        expr = _clamp_expr(shots[-1].x)
        for sh_ in reversed(shots[:-1]):
            expr = f"if(lt(t,{sh_.end:.3f}),{_clamp_expr(sh_.x)},{expr})"
        x = expr.replace(",", "\\,")   # commas inside a filter option must be escaped
    else:
        p = 0.5 if pan == "auto" else float(pan)
        x = f"(iw-ow)*{p:.4f}"
    return f"crop=w=trunc(ih*{w}/{h}/2)*2:h=ih:x={x}:y=0,{tail}"


def movie_filter() -> str:
    """Whole wide picture across the middle on black (title above, captions below)."""
    s = get_settings()
    w, h, fps = s.video_width, s.video_height, s.video_fps
    return f"scale={w}:-2,pad={w}:{h}:0:(oh-ih)/2:black,setsar=1,fps={fps},format=yuv420p"


def blur_filter() -> str:
    s = get_settings()
    w, h, fps = s.video_width, s.video_height, s.video_fps
    return (f"split[bg][fg];[bg]scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},boxblur=28:2,eq=brightness=-0.18[b];"
            f"[fg]scale={w}:-2[f];[b][f]overlay=0:(H-h)/2,setsar=1,fps={fps},format=yuv420p")


def choose_layout(src: str | Path, ranges: list[tuple[float, float]]) -> tuple[str, str | float]:
    """'smart': vertical videos fill the frame; wide videos with people follow them (crop, auto);
    wide videos without people (slides, screens, scenery) keep the whole picture (blur)."""
    sw, sh = probe_size(src)
    if sw / sh <= 0.75:
        return "crop", 0.5
    frames = faces = 0
    for a, b in ranges[:3]:
        for s_ in analyze(src, a, min(b, a + 20), fps=2.0):
            frames += max(1, int((s_.end - s_.start) * 2)); faces += s_.faces
    return ("crop", "auto") if frames and faces / frames >= 0.3 else ("blur", 0.5)


def frame_filter(src: str | Path, layout: str = "crop", pan: str | float = 0.5,
                 ranges: list[tuple[float, float]] | None = None, progress=lambda m: None) -> str:
    """The video filter for a clip. For pan 'auto' each range is analysed and the shots are laid end to end
    on the clip's own timeline (ranges are joined in order)."""
    if layout == "smart":
        layout, pan = choose_layout(src, ranges or [])
        progress(f"   smart layout: {layout}" + (" (following faces)" if pan == "auto" else ""))
    if layout == "movie":
        return movie_filter()
    if layout == "blur":
        return blur_filter()
    if pan != "auto":
        return crop_filter(src, pan)
    shots: list[Shot] = []
    off = 0.0
    for a, b in ranges or []:
        for s_ in analyze(src, a, b):
            shots.append(Shot(s_.start + off, s_.end + off, s_.x, s_.faces))
        off += b - a
    found = sum(s_.faces for s_ in shots)
    progress(f"   framing: {len(shots)} shot(s), faces in {found} frame(s)")
    return crop_filter(src, "auto", shots or None)
