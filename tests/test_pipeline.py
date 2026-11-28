import asyncio
import json
from pathlib import Path

from tests.conftest import FAKE_SEGMENTS, fake_words


def _probe(path):
    import subprocess
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height",
                          "-of", "json", str(path)], capture_output=True, text=True).stdout
    return json.loads(out)["streams"]


def test_subtitles_karaoke_and_chunks(tmp_path):
    from tools.subtitles import chunk_words, even_word_timings, write_ass
    words = even_word_timings("satu dua tiga empat lima enam. tujuh", 5.0)
    assert words[0]["start"] == 0 and abs(words[-1]["end"] - 5.0) < 1e-6
    assert all(len(c) <= 4 for c in chunk_words(words))
    ass = write_ass(tmp_path / "s.ass", words, [("Hook {x}", 0, 2, "Hook")]).read_text()
    assert "\\k" in ass and "Style: Hook" in ass and "Hook (x)" in ass  # braces escaped
    import re
    times = re.findall(r"Dialogue: 1,([^,]+),([^,]+),Karaoke", ass)
    assert all(e1 <= s2 for (_, e1), (s2, _) in zip(times, times[1:]))  # no stacked lines


def test_clipper_heuristic_picks_hooky_non_overlapping():
    from agents.clipper import pick_clips
    picks = pick_clips(FAKE_SEGMENTS, count=2, min_len=15, max_len=30)
    assert 1 <= len(picks) <= 2
    for p in picks:
        assert 15 <= p.end - p.start <= 30
    assert any("secret" in p.hook_text.lower() or "why" in p.hook_text.lower() for p in picks)
    spans = sorted((p.start, p.end) for p in picks)
    assert all(a[1] <= b[0] for a, b in zip(spans, spans[1:]))


def test_script_template_fits_and_trims_overlay():
    from agents import research, script_writer, strategy
    brief = research.run("Skintific 5X Ceramide Low pH Cleanser Super Long Name")
    pkg = script_writer.run(brief, strategy.run(brief))
    assert [v.variation_id for v in pkg.variations] == ["A", "B", "C"]
    for v in pkg.variations:
        assert v.full_narration == " ".join(s.narration for s in v.segments)
        assert all(len(s.on_screen_text) <= 41 for s in v.segments)
        assert sum(s.visual_type.value == "ai_generated" for s in v.segments) == 1


def test_faceless_end_to_end_offline():
    from agents.supervisor import run_pipeline
    from models.schemas import ContentRequest
    st = run_pipeline(ContentRequest(product="Wardah UV Shield Sunscreen"), variations=1)
    assert len(st.publish_packages) == 1
    pkg = st.publish_packages[0]
    video = Path(pkg.video.video_path)
    streams = _probe(video)
    v = next(s for s in streams if s["codec_type"] == "video")
    assert (v["width"], v["height"]) == (1080, 1920)
    assert any(s["codec_type"] == "audio" for s in streams)
    assert pkg.video.duration_seconds > 5
    for f in ("caption.txt", "hashtags.txt", "schedule.json", "script.txt", "thumbnail.jpg"):
        assert (video.parent / f).exists()
    assert len(st.seo.hashtags) == 5 and all(h.startswith("#") and " " not in h for h in st.seo.hashtags)


def test_clipping_end_to_end_with_stub_transcript(sample_video, monkeypatch):
    import workflows.clipping as clipping
    monkeypatch.setattr(clipping, "transcribe", lambda audio, lang=None: (FAKE_SEGMENTS, fake_words(FAKE_SEGMENTS), "en"))
    clips = clipping.run_clipping(str(sample_video), count=2, min_len=15, max_len=30)
    assert clips
    for c in clips:
        streams = _probe(c["path"])
        v = next(s for s in streams if s["codec_type"] == "video")
        assert (v["width"], v["height"]) == (1080, 1920)
        assert any(s["codec_type"] == "audio" for s in streams)


def test_batch_skips_used_products(tmp_path, monkeypatch):
    from typer.testing import CliRunner
    import workflows.batch as batch
    calls = []

    def fake_run(req, **kw):
        from models.schemas import AgentState, PublishPackage
        calls.append(req.product)
        return AgentState(request=req, publish_packages=[PublishPackage()])

    monkeypatch.setattr(batch, "run_pipeline", fake_run)
    f = tmp_path / "p.json"
    f.write_text(json.dumps(["A", {"product": "B"}, "C"]))
    r = CliRunner().invoke(batch.app, ["--input", str(f), "--count", "2"])
    assert r.exit_code == 0, r.output
    assert calls == ["A", "B"]
    calls.clear()
    CliRunner().invoke(batch.app, ["--input", str(f)])
    assert calls == ["C"]


def test_mcp_server_tools_in_memory():
    from mcp.client.client import Client
    from mcp_bridge.server import mcp

    async def go():
        async with Client(mcp) as c:
            names = {t.name for t in (await c.list_tools()).tools}
            res = await c.call_tool("research_product", {"query": "Somethinc Niacinamide Serum"})
            return names, res
    names, res = asyncio.run(go())
    assert {"research_product", "write_script", "run_full_pipeline", "clip_video"} <= names
    assert "Somethinc" in "".join(getattr(b, "text", "") for b in res.content)


def test_analytics_report(tmp_path):
    from agents.analytics import run, stats_file
    f = stats_file()
    f.write_text(f.read_text() + "v1,negative_hook,2026-11-01T19:05,1000,50,5,2,0.4,0\n"
                                 "v2,curiosity_gap,2026-11-02T12:00,300,10,1,0,0.2,0\n")
    rep = run()
    assert rep.total_views == 1300 and rep.best_performing_hook.value == "negative_hook"
    assert rep.best_posting_time == "19:00"


def test_mcp_servers_env_parsing(monkeypatch):
    from config.settings import Settings
    s = Settings(mcp_servers="pw|stdio|npx @playwright/mcp@latest, api|streamable-http|http://x/mcp")
    a, b = s.parse_mcp_servers()
    assert a == {"name": "pw", "transport": "stdio", "command": "npx", "args": ["@playwright/mcp@latest"]}
    assert b["url"] == "http://x/mcp"


def test_faceless_with_claude_written_script_file(tmp_path):
    from typer.testing import CliRunner
    from workflows import faceless
    f = tmp_path / "s.json"
    f.write_text(json.dumps({
        "product": {"product_name": "Glad2Glow Moisturizer"},
        "seo": {"caption": "Custom caption", "hashtags": ["#fyp", "#a", "#b", "#c", "#d"]},
        "variations": [{"variation_id": "A", "segments": [
            {"start_sec": 0, "end_sec": 3, "segment_role": "hook", "narration": "Ini custom hook dari Claude.",
             "on_screen_text": "Custom hook"},
            {"start_sec": 3, "end_sec": 6, "segment_role": "cta", "narration": "Cek keranjang kuning ya.",
             "visual_type": "info_overlay"}]}]}))
    r = CliRunner().invoke(faceless.app, ["--script-file", str(f), "--variations", "1"])
    assert r.exit_code == 0, r.output
    assert "Custom caption" in r.output and "Ini custom hook dari Claude." in r.output
    assert "post_A" in r.output


def test_tighten_removes_fillers_and_pauses():
    from agents.clipper import remap_words, tighten
    words = [{"word": "This", "start": 0.0, "end": 0.3}, {"word": "um,", "start": 0.4, "end": 0.7},
             {"word": "is", "start": 0.8, "end": 1.0}, {"word": "big.", "start": 3.0, "end": 3.4}]
    ranges = tighten(words, 0.0, 4.0)
    assert len(ranges) == 2  # the 2 s pause is cut
    kept = sum(b - a for a, b in ranges)
    assert kept < 2.5
    remapped = remap_words([w for w in words if "um" not in w["word"]], ranges)
    assert remapped[-1]["end"] <= kept + 1e-6 and [w["word"] for w in remapped] == ["This", "is", "big."]


def test_heuristic_mixes_tiers_without_overlap():
    from agents.clipper import heuristic, tier_of
    segs = []
    t = 0.0
    for i in range(240):  # 20 minutes of 5 s lines
        txt = "Here is the biggest mistake nobody talks about!" if i % 9 == 0 else "and then we kept going with the plan."
        segs.append({"start": t, "end": t + 5, "text": txt})
        t += 5
    picks = heuristic(segs, 12)
    assert len(picks) == 12
    tiers = {tier_of(p.duration) for p in picks}
    assert {"short", "medium", "long"} <= tiers
    spans = sorted((p.start, p.end) for p in picks)
    assert all(a[1] <= b[0] for a, b in zip(spans, spans[1:]))


def test_clipping_plan_file_with_cold_open(sample_video, monkeypatch, tmp_path):
    import workflows.clipping as clipping
    monkeypatch.setattr(clipping, "transcribe", lambda audio, lang=None: (FAKE_SEGMENTS, fake_words(FAKE_SEGMENTS), "en"))
    plan = tmp_path / "plan.json"
    plan.write_text(json.dumps({"clips": [
        {"start": 14, "end": 38, "content_type": "educational", "hook_text": "Stop doing this", "score": 0.9,
         "cold_open": [30, 33]},
        {"start": 38, "end": 54, "content_type": "quote", "hook_text": "Focus doubled", "score": 0.7}]}))
    res = clipping.run_clipping(str(sample_video), plan_file=plan, cold_open=True, cta="What do you think?")
    assert len(res) == 2 and all("error" not in r for r in res)
    assert res[0]["file"].startswith("01_educational_24s") and res[0]["length_sec"] > 24  # teaser added
    out = Path(res[0]["path"]).parent
    assert (out / "clips.csv").exists() and (out / "transcript.txt").exists()
    v = next(s for s in _probe(res[1]["path"]) if s["codec_type"] == "video")
    assert (v["width"], v["height"]) == (1080, 1920)
