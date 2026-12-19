#!/usr/bin/env python3
"""Assemble mmannxdream-app/web/ (the installable PWA) from src/. Run: python3 build_web.py"""
import base64, hashlib, json, pathlib, re, shutil
A = pathlib.Path(__file__).resolve().parent; SRC = A / "src"; WEB = A / "web"
SITE = "https://mannxdream1.github.io/MmannXdream-Super-Agent/"

HEAD = """<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#05020c"><meta name="color-scheme" content="dark">
<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icons/favicon-32.png">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="MmannXdream">
<style>html,body{margin:0}:root{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}img{max-width:100%}[hidden]{display:none!important}</style>
<script src="bell.js"></script>
<script src="tasks.js"></script>
<script src="nav.js" defer></script>
"""
def page(body): return HEAD + body + "\n</html>\n"

def main():
    if WEB.exists():
        for p in WEB.iterdir():
            if p.name not in ("vendor", "icons"): (shutil.rmtree if p.is_dir() else pathlib.Path.unlink)(p)
    three = "vendor/three.min.js"
    hero = "data:image/svg+xml;base64," + base64.b64encode((SRC / "hero-default.svg").read_bytes()).decode()
    sc = (SRC / "shadow-command.tpl.html").read_text().replace("__THREE__", three)
    sc = sc.replace("--hero:url(data:image/jpeg;base64,__HERO__)", f"--hero:url({hero})")
    (WEB / "index.html").write_text(page(sc))                     # Shadow Command is the start screen
    (WEB / "workspace.html").write_text(page((SRC / "workspace.html").read_text()))
    (WEB / "progress.html").write_text(page((SRC / "progress.html").read_text()))
    (WEB / "library.html").write_text(page((SRC / "library.html").read_text()))
    (WEB / "downloads.html").write_text(page((SRC / "downloads.html").read_text()))
    (WEB / "upscaler.html").write_text(page((SRC / "upscaler.html").read_text()))
    (WEB / "filters.html").write_text(page((SRC / "filters.html").read_text()))
    (WEB / "deck.html").write_text(page((SRC / "deck.html").read_text()))
    (WEB / "analytics.html").write_text(page((SRC / "analytics.html").read_text()))
    (WEB / "core.html").write_text(page((SRC / "core.html").read_text()))
    (WEB / "shadow.html").write_text(page('<title>Shadow Command</title><meta http-equiv="refresh" content="0;url=index.html"><a href="index.html">Shadow Command</a>'))
    for js in ("tasks.js", "ai.js", "library.js", "planner.js", "clipstudio.js", "editteam.js", "musicgen.js", "voice.js", "filters.js", "exporter.js", "deckui.js", "animkit.js", "videomaker.js", "agents.js", "bell.js"): shutil.copy(SRC / js, WEB / js)
    gl = (SRC / "globe.tpl.html").read_text().replace("__THREE__", three).replace("__LAND__", (SRC / "land.b64").read_text().strip())
    (WEB / "globe.html").write_text(page(gl))
    (WEB / "hud.html").write_text(page((SRC / "hud.html").read_text()))
    (WEB / "command.html").write_text(page((SRC / "command-center.html").read_text()))
    (WEB / "connectors.html").write_text(page((SRC / "connectors.html").read_text()))
    import io, qrcode, qrcode.image.svg
    buf = io.BytesIO(); qrcode.make(SITE, image_factory=qrcode.image.svg.SvgPathImage, box_size=10, border=1).save(buf)
    qr = re.sub(r"<\?xml[^>]*>", "", buf.getvalue().decode())
    (WEB / "install.html").write_text(page((SRC / "install.html").read_text().replace("__SITE__", SITE).replace("__QR__", qr)))
    shutil.copy(SRC / "nav.js", WEB / "nav.js")
    (WEB / "manifest.webmanifest").write_text(json.dumps({
        "name": "MmannXdream", "short_name": "MmannXdream", "id": "./", "start_url": "./index.html", "scope": "./",
        "display": "standalone", "background_color": "#05020c", "theme_color": "#05020c",
        "description": "MmannXdream's command app: Shadow Command, the AI video workspace with in-app auto-clipping, video factory progress, the Global Ops globe, the HUD and the command center.",
        "icons": [{"src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png"},
                  {"src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png"},
                  {"src": "icons/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}],
        "shortcuts": [{"name": "Command Deck", "url": "./deck.html"}, {"name": "Super AI Core Task", "url": "./core.html"}, {"name": "AI video workspace", "url": "./workspace.html"}, {"name": "Analytics", "url": "./analytics.html"}, {"name": "My downloads", "url": "./downloads.html"}, {"name": "File library", "url": "./library.html"}, {"name": "Upscaler", "url": "./upscaler.html"}, {"name": "Filters", "url": "./filters.html"}, {"name": "Video factory progress", "url": "./progress.html"}, {"name": "Global Ops globe", "url": "./globe.html"}, {"name": "HUD", "url": "./hud.html"}]}, indent=2))
    files = sorted(str(p.relative_to(WEB)) for p in WEB.rglob("*") if p.is_file() and p.name != "sw.js")
    ver = hashlib.sha256(b"".join((WEB / f).read_bytes() for f in files)).hexdigest()[:10]
    (WEB / "sw.js").write_text((SRC / "sw.tpl.js").read_text().replace("__VERSION__", ver).replace("__FILES__", json.dumps(["./"] + files)))
    (WEB / ".nojekyll").write_text("")
    print(f"built {len(files) + 1} files, cache version {ver}")

if __name__ == "__main__":
    main()
