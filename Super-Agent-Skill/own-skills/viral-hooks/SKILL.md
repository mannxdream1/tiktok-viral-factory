---
name: viral-hooks
description: Writes scroll-stopping hooks (the first line or first 2 seconds) for TikTok, Reels, Shorts, LinkedIn, X and Facebook, using a matrix of proven psychological combinations (curiosity, FOMO, social proof, aspiration, identity). Use when the user asks for hooks, opening lines, captions that grab attention, title ideas for a video or post, or wants to A/B test openers. Includes the `mxhooks` CLI (free, offline templates or free AI keys) and a kid-safe mode for Made-for-Kids channels.
---

# Viral hooks

The source prompts are in `references/prompts.md` (four versions: quick, advanced for TikTok/Instagram/X, Gen Z app voice, and professional for LinkedIn/X/Facebook). Read it when you need the exact wording.

## Steps

1. **Get the context** (ask only for what's missing, in one message): the topic or content summary, product or app name if any, audience (who, pain point, what they want), desired action, platform, brand voice. If the user just gives a topic, go ahead with sensible defaults.
2. **Pick the mode**:
   - `viral`: TikTok, Reels, Shorts. 2 hooks each for Curiosity x Question, FOMO x Problem-Solution, Social proof x Bold claim, Aspiration x 1st-person story, Identity x Problem-Solution. Under 15 words.
   - `quick`: 5-10 hooks with the five tactics (problem/solution, urgency, POV, emotional language, community).
   - `genz`: lowercase, slangy, user-voiced hooks for an app.
   - `pro`: LinkedIn, X, Facebook: authority, how-to, insightful question, pain point, data. No slang or clickbait.
3. **Write the hooks yourself** following the matrix, then run the checker on them:
   `python3 scripts/mxhooks.py check --mode viral "hook one" "hook two"` (add `--kid-safe` when it applies).
   For drafts without you, `mxhooks gen "topic" --mode viral` works offline, or with a free key in `GEMINI_API_KEY` / `GROQ_API_KEY` / `OPENROUTER_API_KEY`, or the `claude` command. `mxhooks prompt ...` prints the filled prompt for any AI.
4. **Output**: a numbered list, each hook followed by its combination, e.g. `1. (Curiosity x Question) Why does nobody talk about ...?`. Then suggest testing 2-3 per video.

## Rules

- **Honest claims.** Never invent numbers, results, earnings or testimonials ("2x income", "300% engagement"). Use the user's real figures, or write the hook without a number, or leave a `[your number]` slot. The guide's "+300%" is its own marketing, not a fact to repeat.
- **Kid-safe (Little Sunshine Sleep and any Made-for-Kids channel):** write to parents, never to children; no swearing (including the guide's "f*ck [old way]" format), no shouting ALL CAPS hype, at most one gentle emoji, no fear or FOMO aimed at kids, calm and warm. Use `--kid-safe` with the CLI.
- **Platform fit:** short-form hooks under 15 words; professional hooks can be one sentence longer but no slang. Swearing never on LinkedIn.
- **No copying** other creators' exact hooks; formats are fine, wording is original.
- A hook is one part of a video: say so if the user expects hooks alone to make something go viral.

## CLI install

`bash scripts/install_cli.sh` puts `mxhooks` in `~/.local/bin` (Python 3, no packages).
