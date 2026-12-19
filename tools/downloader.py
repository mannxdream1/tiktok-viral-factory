"""Source video download via yt-dlp (or pass-through for local files)."""
from __future__ import annotations

from pathlib import Path


def fetch_video(source: str, dest_dir: Path) -> tuple[Path, str]:
    """Return (local_path, title). Local paths are used as-is."""
    p = Path(source).expanduser()
    if p.exists():
        return p, p.stem
    import yt_dlp
    dest_dir.mkdir(parents=True, exist_ok=True)
    opts = {"format": "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080]/b",
            "merge_output_format": "mp4", "outtmpl": str(dest_dir / "%(id)s.%(ext)s"),
            "quiet": True, "noprogress": True, "noplaylist": True}
    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(source, download=True)
        path = Path(ydl.prepare_filename(info)).with_suffix(".mp4")
    return path, info.get("title", path.stem)
