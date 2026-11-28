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

## 3. Long video → reels (clipping)

**Rights first.** Only clip videos the user made, or ones they have written permission to clip (for example, a creator's official clipping program). Gameplay or streams by other creators get copyright claims and channel strikes when reposted. If the source isn't theirs, say so and ask before going further.

**Two-step mode (preferred: you choose the moments):**
1. `"$SKILL_DIR/scripts/tvf" clipping --source "<file or URL>" --transcribe-only [--language hi|en]` writes `transcript.txt`, with timestamped lines in seconds. The first run downloads the Whisper model, and a multi-hour stream takes a while on a CPU.
2. Read the transcript and write `plan.json`: `{"clips": [{"start", "end", "content_type", "title", "hook_text", "payoff", "score", "cold_open"}]}`.
3. `"$SKILL_DIR/scripts/tvf" clipping --source "<same>" --plan-file plan.json [--cold-open] [--cta "What do you think?"]`

The transcript is cached, so step 3 doesn't transcribe again. Automatic mode: `clipping --source ... --count 50`, which uses the LLM if one is configured and a heuristic otherwise.

**How to choose clips:**

| content_type | Length (s) | Typical use |
|---|---|---|
| `trend` | 7-20 | High-energy trend or meme |
| `funny` | 10-25 | Joke or reaction |
| `quote` | 15-30 | Strong quote, motivation |
| `promo` | 15-30 | Product or service |
| `kids` | 15-40 | Baby, cartoon, character |
| `educational` | 20-45 | Tip or how-to |
| `podcast` | 30-60 | Interview exchange |
| `story` | 30-60 | Story or emotional moment |

- Start on the most interesting line (the hook in the first 1-2 s), never on greetings or setup. End right after the payoff: punchline, conclusion, reaction or answer.
- Use the shortest length that delivers the whole idea. Never pad a clip to reach a length.
- For a first batch, mix the tiers: about 30% at 15-20 s, 45% at 25-35 s, and 25% at 45-60 s, so performance shows which length works.
- `cold_open`: an optional `[start, end]` 1-3 s teaser line from inside the clip, shown first (enable it with `--cold-open`).
- Skip sponsor reads, ads, dead air, and anything that needs earlier context to make sense.
- `hook_text`: up to 7 words, in the video's language, creating curiosity without lying.

**What the renderer does:**
- jump-cuts out pauses over 0.45 s and filler words like "um" and "uh" (turn this off with `--no-tighten`)
- reframes to 9:16 (center crop)
- burns in karaoke captions and the hook overlay

**Output:** `clips/<run>/NN_<type>_<len>s.mp4`, plus `clips.csv`, a review sheet with each clip's tier, length, source timecode, hook and reason. Preview a few clips with `preview.sh` before handing them over.

**After posting:** log average watch time, completion %, replays, shares, saves and follows. If viewers leave before the end, shorten the clip or improve the hook. If they finish and engage, test a slightly longer cut.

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
