# TikTok Video Factory: a Claude Code skill

Ask Claude for a TikTok video and get one. Give it a product name or a TikTok Shop link and it writes the script and renders
ready-to-post 9:16 videos with voiceover, word-by-word karaoke subtitles, hook text, a caption and hashtags. It can also cut long
YouTube or local videos into captioned vertical clips.

Everything runs on your own computer. API keys are optional.

## Install (Claude Code)

1. Install the two requirements, if you don't have them:
   - **Python 3.10+**
     - macOS: `brew install python@3.12`
     - Windows: `winget install Python.Python.3.12`
     - Ubuntu: `sudo apt install python3 python3-venv`
   - **FFmpeg**
     - macOS: `brew install ffmpeg`
     - Windows: `winget install Gyan.FFmpeg`
     - Ubuntu: `sudo apt install ffmpeg`
2. Unzip `tiktok-video-factory.zip` into your Claude skills folder. The folder must stay named `tiktok-video-factory`.
   - macOS / Linux: `unzip tiktok-video-factory.zip -d ~/.claude/skills/`
   - Windows: unzip into `%USERPROFILE%\.claude\skills\`
3. Start Claude Code and ask: **"set up the tiktok video factory skill"**. Claude runs the one-time setup, which takes 2-5 minutes.

## Use

Just ask Claude, for example:

- "Make 2 TikTok videos for Skintific 5X Ceramide Moisturizer, audience girls 18-25"
- "Make a TikTok video for this product: https://shop.tiktok.com/..."
- "Cut 3 clips from this YouTube video: https://youtube.com/watch?v=..."
- "Make videos for all products in products.json"

Videos are saved in `~/TikTokFactory/output/`. Each `post_A/`, `post_B/`... folder has `video.mp4`, `thumbnail.jpg`,
`caption.txt`, `hashtags.txt` and `schedule.json`. Upload them yourself; nothing is posted automatically.

## Optional API keys (for better videos)

Open `~/.claude/skills/tiktok-video-factory/app/.env` in a text editor and fill in whichever you want.
Don't paste keys into the chat.

| Key | Gives you | Cost |
|---|---|---|
| `PIXABAY_API_KEY`, `PEXELS_API_KEY` | Real stock footage. This makes the biggest difference. | Free |
| `ELEVENLABS_API_KEY` | Natural voiceover. Without it the video is silent. | Paid plan, roughly $0.10 per 25-second video |
| `FAL_KEY` | AI product hero shot (Kling) | About $0.35 per shot |
| `OPENAI_API_KEY` | Not needed. Claude writes the scripts itself. | |

## Run it without Claude

```bash
~/.claude/skills/tiktok-video-factory/scripts/tvf doctor
~/.claude/skills/tiktok-video-factory/scripts/tvf faceless --product "Product name" --variations 1
~/.claude/skills/tiktok-video-factory/scripts/tvf clipping --source "https://youtube.com/watch?v=..." --count 3
~/.claude/skills/tiktok-video-factory/scripts/tvf --help
```

On Windows, use `scripts\tvf.ps1` instead of `scripts/tvf`.

## Be responsible

- Only make claims the product actually supports.
- Turn on TikTok's commercial content disclosure for affiliate posts.
- Label AI-generated visuals and voice.
- Only clip videos you have the rights to.

Built on [tiktok-viral-factory](https://github.com/Vanszs/tiktok-viral-factory) (MIT).
