"""Smart 9:16 framing, reel layouts, caption styles and colour emoji (tools.reframe, tools.reelstyle)."""
import subprocess
from pathlib import Path

import pytest

from tools import ffmpeg_tools, reelstyle, reframe


@pytest.fixture(scope="module")
def wide(tmp_path_factory) -> Path:
    """6 s 16:9 clip: moving content on the right for 3 s, then on the left (a camera cut), with a tone."""
    d = tmp_path_factory.mktemp("rf")
    p = d / "wide.mp4"
    g = ("color=c=0x283040:s=1280x720:d=3[bg{i}];testsrc2=s=300x300:d=3[m{i}];[bg{i}][m{i}]overlay=x={x}:y=210[v{i}]")
    graph = ";".join([g.format(i=0, x=880), g.format(i=1, x=100), "[v0][v1]concat=n=2:v=1:a=0,format=yuv420p[v]"])
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=330:duration=6", "-filter_complex", graph,
                    "-map", "[v]", "-map", "0:a", "-c:v", "libx264", "-c:a", "aac", "-shortest", str(p)], check=True)
    return p


def test_parse_pan():
    assert reframe.parse_pan("left") == 0.0 and reframe.parse_pan("right") == 1.0 and reframe.parse_pan("center") == 0.5
    assert reframe.parse_pan("auto") == "auto" and reframe.parse_pan("30%") == pytest.approx(0.3) and reframe.parse_pan(0.7) == 0.7
    with pytest.raises(ValueError):
        reframe.parse_pan("sideways")


def test_cut_detected_and_crop_expression(wide):
    shots = reframe.analyze(wide, 0, 6)
    assert len(shots) == 2 and shots[0].end == pytest.approx(3.0, abs=0.3)
    assert shots[0].x > 0.6 and shots[1].x < 0.4   # no face here, so it follows what moves
    vf = reframe.crop_filter(wide, "auto", shots)
    assert "if(lt(t\\," in vf and "crop=w=" in vf and "\\," in vf and ",max(" not in vf.split("crop=")[1].split(":y=")[0].replace("\\,", "")


def test_emoji_for_and_png(tmp_path):
    assert reelstyle.emoji_for("Real money comes fast") == "💰"
    assert reelstyle.emoji_for("plain words here") is None
    png = reelstyle.emoji_png("🔥", 120, str(tmp_path))
    if png is None:
        pytest.skip("no colour emoji font on this machine")
    from PIL import Image
    im = Image.open(png).convert("RGBA")
    assert im.size == (120, 120) and len({px[:3] for px in im.getdata() if px[3] > 200}) > 20   # really in colour


@pytest.mark.parametrize("layout,style", [("smart", "bold"), ("movie", "cinema"), ("blur", "neon")])
def test_render_reel_layouts(wide, tmp_path, layout, style):
    words = [{"word": w, "start": i * 0.45, "end": i * 0.45 + 0.4} for i, w in enumerate("This is how you close a sales deal and make real money".split())]
    vf = reframe.frame_filter(wide, layout, "auto", [(0, 6)])
    shown = "movie" if vf == reframe.movie_filter() else "crop"
    ass, caps = reelstyle.write_reel_ass(tmp_path / "s.ass", words, 6.0, "This is what *top-tier sales* looks like", "", shown, style)
    assert "Hook" in ass.read_text() and caps
    emojis = reelstyle.emoji_overlays(caps, shown, tmp_path, dur=6.0)
    out = ffmpeg_tools.render_reel(wide, tmp_path / "r.mp4", [(0.0, 6.0)], vf, ass, emojis)
    w, h = (int(x) for x in subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                                            "-of", "csv=p=0", str(out)], capture_output=True, text=True).stdout.strip().split(","))
    assert (w, h) == (1080, 1920) and ffmpeg_tools.probe_duration(out) == pytest.approx(6.0, abs=0.3)


def test_emoji_spacing(tmp_path):
    caps = [(i * 0.8, i * 0.8 + 0.7, t) for i, t in enumerate(["make money", "so funny lol", "big money", "love it", "wow amazing", "money money"])]
    out = reelstyle.emoji_overlays(caps, "crop", tmp_path, dur=10.0)
    if not out:
        pytest.skip("no colour emoji font on this machine")
    assert all(b[1] - a[2] >= 3.0 for a, b in zip(out, out[1:]))   # one emoji at most every 3 s
