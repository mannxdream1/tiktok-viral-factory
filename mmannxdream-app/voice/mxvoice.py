#!/usr/bin/env python3
"""mxvoice: free, offline voice-over for MmannXdream.

Uses Kokoro-82M (Apache-2.0 weights, commercial use allowed) through kokoro-onnx (MIT).
54 voices: American and British English, Hindi, Spanish, French, Italian, Portuguese,
Japanese and Mandarin.

  mxvoice setup                          download the voice model (about 120 MB, once)
  mxvoice voices [--lang en]             list voices
  mxvoice say "Hello!" -v af_heart -o hello.wav
  mxvoice script video.json -o voice.wav [--cast Bunny=af_bella,Moon=bm_george] [--voice af_heart]
  mxvoice dub video.mp4 video.json -o video-voiced.mp4 [--cast ...] [--music 0.35]
  mxvoice serve [--port 8787]            voice server for the MmannXdream app (this computer only)
"""
import argparse, io, json, os, re, subprocess, sys, tempfile, threading, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOME = os.environ.get("MXVOICE_HOME") or os.path.join(os.path.expanduser("~"), ".mmannxdream", "voices")
BASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"
FILES = {"kokoro-v1.0.int8.onnx": 92361271, "voices-v1.0.bin": 28214398}
LANGS = {"a": ("en-us", "English (US)"), "b": ("en-gb", "English (UK)"), "e": ("es", "Spanish"), "f": ("fr-fr", "French"),
         "h": ("hi", "Hindi"), "i": ("it", "Italian"), "j": ("ja", "Japanese"), "p": ("pt-br", "Portuguese (BR)"), "z": ("cmn", "Mandarin")}
# Voices that suit the app's characters when "Auto" is chosen
CAST = {"bunny": "af_sky", "cat": "af_nicole", "bear": "am_michael", "fox": "am_puck", "owl": "bm_george", "dino": "am_fenrir",
        "robot": "am_echo", "kid": "af_bella", "moon": "bf_emma", "star": "af_nova", "narrator": "af_heart"}
MAX_TEXT = 3000


def voice_info(vid):
    lang, lname = LANGS.get(vid[:1], ("en-us", "English (US)"))
    gender = "female" if vid[1:2] == "f" else "male"
    name = vid.split("_", 1)[1].replace("_", " ").title()
    return {"id": vid, "name": name, "lang": lang, "language": lname, "gender": gender}


_model, _lock = None, threading.Lock()


def model():
    global _model
    if _model is None:
        paths = [os.path.join(HOME, f) for f in FILES]
        if not all(os.path.exists(p) for p in paths):
            sys.exit("The voice model isn't downloaded yet. Run: mxvoice setup")
        from kokoro_onnx import Kokoro
        _model = Kokoro(*paths)
    return _model


def synth(text, voice="af_heart", speed=1.0):
    text = clean(text)[:MAX_TEXT]
    if not text:
        return None, 24000
    k = model()
    if voice not in k.get_voices():
        raise ValueError(f"Unknown voice: {voice}. See: mxvoice voices")
    with _lock:
        samples, sr = k.create(text, voice=voice, speed=max(0.5, min(2.0, float(speed))), lang=voice_info(voice)["lang"])
    return samples, sr


EMOJI = re.compile("[\U0001F000-\U0001FAFF☀-➿️‍]")


def clean(text):
    t = EMOJI.sub("", str(text or ""))
    t = re.sub(r"\[[^\]]*\]|\([^)]*\)|\*+|#+", " ", t)          # stage directions, markdown
    return re.sub(r"\s+", " ", t).strip()


def split_speaker(line):
    m = re.match(r"^\s*([A-Z][\w .'-]{0,24}):\s*(.+)$", str(line or ""), re.S)
    return (m.group(1).strip(), m.group(2)) if m else ("", line)


def pick_voice(speaker, cast, default):
    s = (speaker or "").lower()
    for name, vid in cast.items():
        if name.lower() == s or (s and name.lower() in s):
            return vid
    if not s or "narrat" in s:
        return cast.get("Narrator", default)
    for kind, vid in CAST.items():
        if kind in s:
            return vid
    return default


def wav_bytes(samples, sr):
    import soundfile as sf
    buf = io.BytesIO(); sf.write(buf, samples, sr, format="WAV", subtype="PCM_16"); return buf.getvalue()


def build_track(script, cast, default, speed):
    """Voice each segment and place it at its start time. Returns (samples, sr, report)."""
    import numpy as np
    data = json.load(open(script)) if isinstance(script, str) else script
    segs = data.get("segments") or (data.get("variations") or [{}])[0].get("segments") or []
    if not segs:
        sys.exit("No segments found in the script.")
    sr, parts, report, end = 24000, [], [], 0.0
    for s in sorted(segs, key=lambda x: float(x.get("start_sec", 0))):
        sp, line = split_speaker(s.get("narration", ""))
        sp = s.get("speaker") or sp
        vid = pick_voice(sp, cast, default)
        audio, sr = synth(line, vid, speed)
        if audio is None:
            continue
        at = max(float(s.get("start_sec", 0)) + 0.1, end)          # never overlap the previous line
        parts.append((at, audio)); end = at + len(audio) / sr
        slot = float(s.get("end_sec", at)) - float(s.get("start_sec", 0))
        report.append({"at": round(at, 2), "seconds": round(len(audio) / sr, 2), "voice": vid, "speaker": sp or "Narrator",
                       "fits": len(audio) / sr <= slot + 0.05})
    total = max(end, max(float(s.get("end_sec", 0)) for s in segs))
    track = np.zeros(int(total * sr) + sr // 2, dtype="float32")
    for at, a in parts:
        i = int(at * sr); track[i:i + len(a)] += a[: len(track) - i]
    return track, sr, report


def parse_cast(text):
    cast = {}
    for pair in filter(None, (text or "").split(",")):
        if "=" in pair:
            k, v = pair.split("=", 1); cast[k.strip()] = v.strip()
    return cast


def cmd_setup(a):
    os.makedirs(HOME, exist_ok=True)
    for f, size in FILES.items():
        p = os.path.join(HOME, f)
        if os.path.exists(p) and os.path.getsize(p) == size:
            print(f"ok  {f}"); continue
        print(f"downloading {f} ({size // 1_000_000} MB)…", flush=True)
        tmp = p + ".part"; urllib.request.urlretrieve(BASE + f, tmp)
        if os.path.getsize(tmp) != size:
            os.remove(tmp); sys.exit(f"{f} downloaded incompletely; run mxvoice setup again.")
        os.replace(tmp, p); print(f"ok  {f}")
    print(f"Voices ready in {HOME}. Try: mxvoice say \"Hello!\" -o hello.wav")


def cmd_voices(a):
    for v in sorted(model().get_voices()):
        i = voice_info(v)
        if a.lang and not (i["lang"].startswith(a.lang) or a.lang.lower() in i["language"].lower()):
            continue
        print(f"{v:16} {i['name']:12} {i['gender']:7} {i['language']}")


def cmd_say(a):
    s, sr = synth(a.text, a.voice, a.speed)
    if s is None:
        sys.exit("Nothing to say.")
    open(a.out, "wb").write(wav_bytes(s, sr)); print(f"saved {a.out} ({len(s) / sr:.1f} s, {a.voice})")


def cmd_script(a):
    t, sr, rep = build_track(a.script, parse_cast(a.cast), a.voice, a.speed)
    open(a.out, "wb").write(wav_bytes(t, sr))
    for r in rep:
        print(f"{r['at']:7.2f}s  {r['seconds']:5.2f}s  {r['voice']:12} {r['speaker']}{'' if r['fits'] else '  (longer than its scene)'}")
    print(f"saved {a.out} ({len(t) / sr:.1f} s)")


def cmd_dub(a):
    t, sr, rep = build_track(a.script, parse_cast(a.cast), a.voice, a.speed)
    with tempfile.TemporaryDirectory() as d:
        w = os.path.join(d, "voice.wav"); open(w, "wb").write(wav_bytes(t, sr))
        has_audio = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", a.video],
                                   capture_output=True, text=True).stdout.strip()
        if has_audio:
            mix = f"[0:a]volume={a.music}[m];[1:a]volume=1.6[v];[m][v]amix=inputs=2:duration=first:normalize=0[a]"
        else:
            mix = "[1:a]volume=1.6,apad[a]"
        cmd = ["ffmpeg", "-y", "-loglevel", "error", "-i", a.video, "-i", w, "-filter_complex", mix, "-map", "0:v", "-map", "[a]",
               "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-shortest", a.out]
        subprocess.run(cmd, check=True)
    print(f"saved {a.out} with {len(rep)} voiced lines")


class Handler(BaseHTTPRequestHandler):
    def _head(self, code, ctype="application/json", n=None):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        if n is not None:
            self.send_header("Content-Length", str(n))
        self.end_headers()

    def _json(self, code, obj):
        b = json.dumps(obj).encode(); self._head(code, n=len(b)); self.wfile.write(b)

    def do_OPTIONS(self):
        self._head(204, n=0)

    def do_GET(self):
        if self.path.startswith("/health"):
            return self._json(200, {"ok": True, "engine": "kokoro", "voices": len(model().get_voices())})
        if self.path.startswith("/voices"):
            return self._json(200, [voice_info(v) for v in sorted(model().get_voices())])
        self._json(404, {"error": "not found"})

    def do_POST(self):
        if not self.path.startswith("/tts"):
            return self._json(404, {"error": "not found"})
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if n > 20000:
                return self._json(413, {"error": "text too long"})
            req = json.loads(self.rfile.read(n) or b"{}")
            s, sr = synth(req.get("text", ""), req.get("voice", "af_heart"), req.get("speed", 1.0))
            if s is None:
                return self._json(400, {"error": "no text"})
            b = wav_bytes(s, sr); self._head(200, "audio/wav", len(b)); self.wfile.write(b)
        except ValueError as e:
            self._json(400, {"error": str(e)})
        except Exception as e:  # keep the server up
            self._json(500, {"error": str(e)})

    def log_message(self, *a):
        pass


def cmd_serve(a):
    model()
    srv = ThreadingHTTPServer(("127.0.0.1", a.port), Handler)
    print(f"MmannXdream voice server on http://127.0.0.1:{a.port} ({len(model().get_voices())} voices). Keep this window open; Ctrl+C stops it.", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


def main():
    p = argparse.ArgumentParser(prog="mxvoice", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("setup").set_defaults(fn=cmd_setup)
    v = sub.add_parser("voices"); v.add_argument("--lang", default=""); v.set_defaults(fn=cmd_voices)
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("-v", "--voice", default="af_heart"); common.add_argument("--speed", type=float, default=1.0)
    s = sub.add_parser("say", parents=[common]); s.add_argument("text"); s.add_argument("-o", "--out", default="voice.wav"); s.set_defaults(fn=cmd_say)
    s = sub.add_parser("script", parents=[common]); s.add_argument("script"); s.add_argument("-o", "--out", default="voice.wav")
    s.add_argument("--cast", default="", help="Bunny=af_sky,Moon=bf_emma,Narrator=af_heart"); s.set_defaults(fn=cmd_script)
    s = sub.add_parser("dub", parents=[common]); s.add_argument("video"); s.add_argument("script"); s.add_argument("-o", "--out", default="voiced.mp4")
    s.add_argument("--cast", default=""); s.add_argument("--music", type=float, default=0.35, help="volume of the video's own sound under the voice (0-1)")
    s.set_defaults(fn=cmd_dub)
    s = sub.add_parser("serve"); s.add_argument("--port", type=int, default=8787); s.set_defaults(fn=cmd_serve)
    a = p.parse_args(); a.fn(a)


if __name__ == "__main__":
    main()
