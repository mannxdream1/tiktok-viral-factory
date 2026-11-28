---
name: tiktok-video-factory
description: Makes ready-to-post vertical TikTok/Reels/Shorts videos. Turns a product name or TikTok Shop link into scripted 9:16 videos with voiceover, karaoke subtitles, hook text, caption and hashtags, and cuts long YouTube/local videos into captioned vertical clips. Use when the user wants a TikTok/Reels/Shorts video, affiliate product video, faceless video, video clips from a long video, or a batch of videos.
license: MIT
metadata:
  version: "1.0.0"
---

# TikTok Video Factory

A local pipeline (Python + FFmpeg) bundled in `app/` next to this file. You drive it with shell commands, read its output, and check the rendered frames before you hand anything over.

`SKILL_DIR` below means the folder this SKILL.md is in. Run every command through the wrapper `"$SKILL_DIR/scripts/tvf"` (Windows: `"$SKILL_DIR\scripts\tvf.ps1"`); it activates the bundled environment and keeps outputs in `~/TikTokFactory/output` (override with `TVF_OUTPUT`).

## 0. First run: setup

If `"$SKILL_DIR/app/.venv"` does not exist, run setup once (2-5 minutes):

- macOS / Linux: `bash "$SKILL_DIR/scripts/setup.sh"`
- Windows (PowerShell): `powershell -ExecutionPolicy Bypass -File "$SKILL_DIR\scripts\setup.ps1"`

Setup needs Python 3.10+ and FFmpeg. If it reports one is missing, tell the user the exact install command it printed and stop. Then run `"$SKILL_DIR/scripts/tvf" doctor` to see which integrations are on.

## 1. Keys (all optional)

Keys live in `"$SKILL_DIR/app/.env"`. Never ask the user to paste a key into the chat. Tell them to open that file and fill in the line themselves.

| Key | Without it |
|---|---|
| `ELEVENLABS_API_KEY` | Silent preview track. The video is not postable as a voiced video; say so. |
| `PIXABAY_API_KEY` / `PEXELS_API_KEY` (free) | Product photo with slow zoom, or colored backgrounds |
| `FAL_KEY` (Kling, about $0.35 per hero shot) | Product photo zoom instead of an AI product shot |
| `OPENAI_API_KEY` (or any OpenAI-compatible endpoint) | Not needed if you write the script yourself (step 2) |

Pixabay and Pexels are free and make the biggest visual difference. Recommend those first, then ElevenLabs.

## 2. Product → videos (faceless)

Prefer writing the script yourself. It is better than the template fallback and needs no OpenAI key:

1. Collect: product name, link (if any), product image URL (if any), audience, language. Default language is casual Bahasa Indonesia for Indonesian TikTok Shop; use the user's language if they ask.
2. Run `"$SKILL_DIR/scripts/tvf" script-schema` to see the format, then write a JSON file (in the output folder) with `product`, `seo` and 1-3 `variations`:
   - Segments in order hook (0-3s) → problem → solution → cta, contiguous times, total 15-35s.
   - About 2.5 spoken words per second. Count the words so the narration fits each segment.
   - Exactly one `ai_generated` segment per variation (the product hero shot). Human moments are `stock_footage` with an English `stock_search_query` ("woman applying serum closeup"). Price and benefit cards are `info_overlay`.
   - `on_screen_text` 6 words max. The hook text must stop the scroll on its own.
   - Variations: A and B share an angle with different hooks; C takes a different approach.
   - Caption up to 150 characters, exactly 5 hashtags: 2 broad (#fyp, #racuntiktok), 2 niche, 1 specific.
3. Render: `"$SKILL_DIR/scripts/tvf" faceless --script-file <file.json> --variations <n>`

Quick alternative without writing a script: `"$SKILL_DIR/scripts/tvf" faceless --product "<name or URL>" --variations 1` (uses OpenAI if configured, otherwise templates).

## 3. Long video → clips

`"$SKILL_DIR/scripts/tvf" clipping --source "<YouTube URL or file path>" --count 3 [--language id|en] [--cta "<end text>"]`

The first run downloads the Whisper speech model. Clips land in `output/clips/<run>/clip_N.mp4` with `clips.json` (start, end, hook, reason). Only clip videos the user owns or has permission to reuse; if the source is someone else's, say so and suggest crediting them in the caption.

## 4. Batch

Write a JSON list (names, URLs, or `{"product": ..., "audience": ...}`), then `"$SKILL_DIR/scripts/tvf" batch --input <file> --count 10`. It skips products already made and stops at `MONTHLY_BUDGET_USD`.

## 5. Check before handing over (always)

Run `bash "$SKILL_DIR/scripts/preview.sh" <video.mp4>`. It writes a contact sheet PNG next to the video. On Windows without bash, run `ffmpeg -i <video.mp4> -vf "fps=0.3,scale=270:-1,tile=6x1" -frames:v 1 <video>.preview.png` instead. Open and look at it. Check that:
- the hook text is readable and not cut off
- subtitles don't cover the hook text or each other
- the visuals match each segment
- the video isn't a silent preview the user thinks is final

Fix the script file and re-render if anything is off. Then give the user:
- the path of each `post_X/` folder (video, thumbnail, caption.txt, hashtags.txt, schedule.json)
- the caption and hashtags
- the run cost
- anything that used a fallback

## 6. Track results

After posting, the user adds one row per video to `output/state/stats.csv` (`video_id,hook_formula,posted_at,views,likes,comments,shares,completion_rate,commission_idr`). `"$SKILL_DIR/scripts/tvf" analytics` reports the best hook and posting hour. Future strategy runs read it automatically.

## Rules

- Don't invent product claims: SPF, BPOM or other certifications, clinical results, sales or rating numbers. Use only what the user or the product page gave.
- Affiliate videos need disclosure. Remind the user to turn on TikTok's "commercial content" toggle.
- Videos with an AI-generated hero shot or AI voice should use TikTok's AI-generated content label.
- Never post on the user's behalf. Auto-posting is not built; the output is an upload package.

## Troubleshooting

- `ffmpeg not found`: install FFmpeg (macOS `brew install ffmpeg`, Windows `winget install Gyan.FFmpeg`, Ubuntu `sudo apt install ffmpeg`), then open a new terminal.
- YouTube download errors: update the downloader with `"$SKILL_DIR/app/.venv/bin/pip" install -U yt-dlp`.
- Square boxes instead of letters: set `SUBTITLE_FONT_PATH` in `.env` to a `.ttf` that covers the language.
- Sound effects and music: drop `whoosh.mp3`, `dramatic_boom.mp3`, `ding.mp3`, `splash.mp3`, `cash_register.mp3` and a `music*.mp3` into `"$SKILL_DIR/app/sfx/"`.
