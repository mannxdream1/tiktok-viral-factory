"""FFmpeg helpers: normalize clips to 9:16, build fallback visuals, concat, mux, burn subtitles."""
from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

from config.settings import get_settings

FALLBACK_FONTS = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    "C:/Windows/Fonts/arialbd.ttf",
]


class FFmpegError(RuntimeError):
    pass


def ffmpeg_bin() -> str:
    return get_settings().ffmpeg_path or "ffmpeg"


def ffprobe_bin() -> str:
    b = ffmpeg_bin()
    return str(Path(b).with_name("ffprobe")) if "/" in b or "\\" in b else "ffprobe"


def run(args: list[str]) -> None:
    proc = subprocess.run([ffmpeg_bin(), "-hide_banner", "-loglevel", "error", "-y", *args],
                          capture_output=True, text=True)
    if proc.returncode != 0:
        raise FFmpegError(proc.stderr.strip()[-2000:] or "ffmpeg failed")


def has_ffmpeg() -> bool:
    return shutil.which(ffmpeg_bin()) is not None or Path(ffmpeg_bin()).exists()


def probe_duration(path: str | Path) -> float:
    out = subprocess.run([ffprobe_bin(), "-v", "error", "-show_entries", "format=duration",
                          "-of", "json", str(path)], capture_output=True, text=True)
    try:
        return float(json.loads(out.stdout)["format"]["duration"])
    except (KeyError, ValueError, json.JSONDecodeError):
        return 0.0


def font_path() -> str:
    s = get_settings()
    candidates = [s.subtitle_font_path] if s.subtitle_font_path else []
    candidates += sorted(str(p) for p in Path("fonts").glob("*.ttf")) + FALLBACK_FONTS
    for c in candidates:
        if c and Path(c).exists():
            return c
    return ""


def _size() -> tuple[int, int, int]:
    s = get_settings()
    return s.video_width, s.video_height, s.video_fps


def _vertical_filter() -> str:
    w, h, fps = _size()
    # scale to cover, then center-crop to exact 9:16
    return (f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},"
            f"setsar=1,fps={fps},format=yuv420p")


def normalize_clip(src: str | Path, dst: str | Path, duration: float, start: float = 0.0) -> Path:
    """Trim (looping if too short) and center-crop any clip to the target 9:16 size, no audio."""
    run(["-stream_loop", "-1", "-ss", f"{start:.3f}", "-i", str(src), "-t", f"{duration:.3f}",
         "-vf", _vertical_filter(), "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
         str(dst)])
    return Path(dst)


def image_to_clip(image: str | Path, dst: str | Path, duration: float) -> Path:
    """Slow Ken Burns zoom over a still image (fallback when there is no stock/AI footage)."""
    w, h, fps = _size()
    frames = max(1, int(duration * fps))
    vf = (f"scale={w * 2}:{h * 2}:force_original_aspect_ratio=increase,crop={w * 2}:{h * 2},"
          f"zoompan=z='min(zoom+0.0008,1.15)':d={frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
          f":s={w}x{h}:fps={fps},setsar=1,format=yuv420p")
    run(["-loop", "1", "-i", str(image), "-t", f"{duration:.3f}", "-vf", vf, "-an",
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", str(dst)])
    return Path(dst)


def color_clip(dst: str | Path, duration: float, color: str = "0x1a1a2e") -> Path:
    """Plain colored background clip (last-resort visual)."""
    w, h, fps = _size()
    run(["-f", "lavfi", "-i", f"color=c={color}:s={w}x{h}:r={fps}:d={duration:.3f}",
         "-vf", "format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", str(dst)])
    return Path(dst)


def silent_audio(dst: str | Path, duration: float) -> Path:
    run(["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-t", f"{duration:.3f}",
         "-c:a", "libmp3lame", "-q:a", "4", str(dst)])
    return Path(dst)


def concat_clips(clips: list[Path], dst: str | Path) -> Path:
    """Concat already-normalized clips (same codec/size/fps)."""
    lst = Path(dst).with_suffix(".txt")
    lst.write_text("".join(f"file '{Path(c).resolve()}'\n" for c in clips))
    run(["-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(dst)])
    lst.unlink(missing_ok=True)
    return Path(dst)


def _escape_filter_path(p: str | Path) -> str:
    return str(Path(p).resolve()).replace("\\", "/").replace(":", "\\:").replace("'", "\\'")


def compose_final(video: Path, voice: Path | None, dst: str | Path, ass_subs: Path | None = None,
                  music: Path | None = None, sfx: list[tuple[float, Path]] | None = None,
                  music_volume: float = 0.15) -> Path:
    """Mux voiceover + optional music/SFX under the visual track and burn ASS subtitles."""
    inputs = ["-i", str(video)]
    audio_labels: list[str] = []
    filters: list[str] = []
    idx = 1
    if voice:
        inputs += ["-i", str(voice)]
        filters.append(f"[{idx}:a]aresample=44100,volume=1.0[a{idx}]")
        audio_labels.append(f"[a{idx}]")
        idx += 1
    if music:
        inputs += ["-stream_loop", "-1", "-i", str(music)]
        filters.append(f"[{idx}:a]aresample=44100,volume={music_volume}[a{idx}]")
        audio_labels.append(f"[a{idx}]")
        idx += 1
    for at, path in sfx or []:
        inputs += ["-i", str(path)]
        ms = int(at * 1000)
        filters.append(f"[{idx}:a]aresample=44100,volume=0.6,adelay={ms}|{ms}[a{idx}]")
        audio_labels.append(f"[a{idx}]")
        idx += 1

    vf = "null"
    if ass_subs:
        fdir = Path(font_path()).parent if font_path() else None
        vf = f"ass='{_escape_filter_path(ass_subs)}'"
        if fdir:
            vf += f":fontsdir='{_escape_filter_path(fdir)}'"
    filters.insert(0, f"[0:v]{vf}[vout]")

    args = [*inputs]
    if audio_labels:
        filters.append(f"{''.join(audio_labels)}amix=inputs={len(audio_labels)}:duration=first:"
                       f"dropout_transition=0:normalize=0[aout]")
        args += ["-filter_complex", ";".join(filters), "-map", "[vout]", "-map", "[aout]",
                 "-c:a", "aac", "-b:a", "192k"]
    else:
        args += ["-filter_complex", ";".join(filters), "-map", "[vout]"]
    args += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
             "-movflags", "+faststart", "-shortest", str(dst)]
    run(args)
    return Path(dst)


def extract_audio(src: str | Path, dst: str | Path) -> Path:
    run(["-i", str(src), "-vn", "-ac", "1", "-ar", "16000", str(dst)])
    return Path(dst)


def cut_vertical_with_audio(src: str | Path, dst: str | Path, start: float, end: float,
                            ass_subs: Path | None = None) -> Path:
    """Cut [start, end] from a source video, reframe to 9:16, keep audio, burn subtitles."""
    vf = _vertical_filter()
    if ass_subs:
        vf += f",ass='{_escape_filter_path(ass_subs)}'"
        if font_path():
            vf += f":fontsdir='{_escape_filter_path(Path(font_path()).parent)}'"
    run(["-ss", f"{start:.3f}", "-i", str(src), "-t", f"{end - start:.3f}", "-vf", vf,
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-c:a", "aac", "-b:a", "160k",
         "-movflags", "+faststart", str(dst)])
    return Path(dst)


def thumbnail(src: str | Path, dst: str | Path, at: float = 1.0) -> Path:
    run(["-ss", f"{at:.3f}", "-i", str(src), "-frames:v", "1", "-q:v", "3", str(dst)])
    return Path(dst)


def cut_ranges_vertical(src: str | Path, dst: str | Path, ranges: list[tuple[float, float]],
                        ass_subs: Path | None = None) -> Path:
    """Join several [start, end] ranges of a source (jump cuts), reframe to 9:16, keep audio, burn subtitles."""
    if not ranges:
        raise FFmpegError("no ranges to cut")
    t0 = max(0.0, min(a for a, _ in ranges) - 1.0)
    t1 = max(b for _, b in ranges) + 1.0
    parts, labels = [], []
    for i, (a, b) in enumerate(ranges):
        a, b = a - t0, b - t0
        parts.append(f"[0:v]trim=start={a:.3f}:end={b:.3f},setpts=PTS-STARTPTS[v{i}];"
                     f"[0:a]atrim=start={a:.3f}:end={b:.3f},asetpts=PTS-STARTPTS,"
                     f"afade=t=in:d=0.02,afade=t=out:st={max(0.0, b - a - 0.02):.3f}:d=0.02[a{i}]")
        labels.append(f"[v{i}][a{i}]")
    vf = _vertical_filter()
    if ass_subs:
        vf += f",ass='{_escape_filter_path(ass_subs)}'"
        if font_path():
            vf += f":fontsdir='{_escape_filter_path(Path(font_path()).parent)}'"
    graph = ";".join(parts) + f";{''.join(labels)}concat=n={len(ranges)}:v=1:a=1[cv][ca];[cv]{vf}[vout]"
    run(["-ss", f"{t0:.3f}", "-t", f"{t1 - t0:.3f}", "-i", str(src), "-filter_complex", graph,
         "-map", "[vout]", "-map", "[ca]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
         "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(dst)])
    return Path(dst)


def render_reel(src: str | Path, dst: str | Path, ranges: list[tuple[float, float]], frame_vf: str,
                ass_subs: Path | None = None, emojis: list[tuple[str, float, float, int, int]] | None = None) -> Path:
    """Join [start, end] ranges of a source (jump cuts), frame them for 9:16 with `frame_vf` (see tools.reframe),
    burn the subtitles, and pop colour emoji PNGs in at their times: (png, start, end, x, y) on the reel's timeline."""
    if not ranges:
        raise FFmpegError("no ranges to cut")
    t0 = max(0.0, min(a for a, _ in ranges) - 1.0)
    t1 = max(b for _, b in ranges) + 1.0
    parts, labels = [], []
    for i, (a, b) in enumerate(ranges):
        a, b = a - t0, b - t0
        parts.append(f"[0:v]trim=start={a:.3f}:end={b:.3f},setpts=PTS-STARTPTS[v{i}];"
                     f"[0:a]atrim=start={a:.3f}:end={b:.3f},asetpts=PTS-STARTPTS,"
                     f"afade=t=in:d=0.02,afade=t=out:st={max(0.0, b - a - 0.02):.3f}:d=0.02[a{i}]")
        labels.append(f"[v{i}][a{i}]")
    vf = frame_vf
    if ass_subs:
        vf += f",ass='{_escape_filter_path(ass_subs)}'"
        if font_path():
            vf += f":fontsdir='{_escape_filter_path(Path(font_path()).parent)}'"
    graph = ";".join(parts) + f";{''.join(labels)}concat=n={len(ranges)}:v=1:a=1[cv][ca];[cv]{vf}[f0]"
    inputs: list[str] = []
    last = "f0"
    for k, (png, a, b, x, y) in enumerate(emojis or []):
        n = k + 1
        inputs += ["-loop", "1", "-t", f"{b + 0.2:.3f}", "-i", str(png)]
        fo = max(a, b - 0.12)
        graph += (f";[{n}:v]format=rgba,fade=t=in:st={a:.3f}:d=0.12:alpha=1,fade=t=out:st={fo:.3f}:d=0.12:alpha=1[e{n}]"
                  f";[{last}][e{n}]overlay=x={x}:y={y}:enable='between(t,{a:.3f},{b:.3f})':eof_action=pass[f{n}]")
        last = f"f{n}"
    run(["-ss", f"{t0:.3f}", "-t", f"{t1 - t0:.3f}", "-i", str(src), *inputs, "-filter_complex", graph,
         "-map", f"[{last}]", "-map", "[ca]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
         "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-shortest", str(dst)])
    return Path(dst)
