---
name: reels-playbook
description: The editor's playbook for turning a long video (podcast, talk, vlog, tutorial, gameplay, kids story) into reels and shorts that hold attention. Covers picking moments, hooks, pacing, 9:16 framing from any shape of video, caption and emoji style, audio, endings and a QC checklist, and how to run the repo's clipping pipeline with smart, movie, left/right framing. Use whenever the user wants reels, shorts or clips cut from a long video, a "movie edit" style reel, or asks why a reel isn't holding viewers.
---

# Reels playbook

Act as the best short-form editor and writer in the room. The viewer decides in about 1.5 seconds, so every choice serves the hook, the payoff and the loop.

**Rights first.** Only clip videos the owner made or has permission to use. Movie or TV "edit" reels of other people's footage are not allowed: copy the *format* (title band, captions, pacing), never the footage.

## 1. Pick the moments (score each candidate 0–100)

| Weight | What earns it |
|---|---|
| Hook 30 | The first sentence works with no context: a question, a bold claim, a surprise, a number |
| Payoff 25 | It lands: an answer, a punchline, a result, a twist |
| Standalone 20 | Makes sense alone. Never open on "so", "and", "but", or a "he/she/it" the viewer hasn't met |
| Emotion 15 | Laughter, tension, warmth, awe |
| Pace 10 | Dense: no long pauses, no setup the viewer doesn't need |

Keep 20–45 s (up to 60 s for a strong story). Make 3–8 reels per long video; never two from the same idea.

## 2. Hooks

- Spoken hook lands in the first 1–2 s. Cut straight into the sentence, no "hi guys".
- On-screen headline: 3–8 words, 1–2 accent words in yellow (`*star*` them), **never repeating** the spoken line word for word.
- Formulas, from the skill **viral-hooks** (`mxhooks gen "<topic>" --kid-safe` for the kids channel): curiosity gap, contrarian, "I tried X", number list, mistake, before/after, call-out ("Parents who…"), stakes, secret, story cold-open.
- Honest only: the reel must deliver what the hook promises.

## 3. Pacing

- Cut silences over ~0.4 s but keep a breath so speech doesn't sound chopped.
- Something changes every 2–4 s: a cut, a punch-in, a caption pop, a B-roll or an emoji.
- Punch-in zoom of at most 1.15×, no more than every ~4 s, on emphasis words.
- End on the payoff and loop cleanly: the last line should lead back into the first.

## 4. Framing any video to 9:16

| Source | Layout | What it does |
|---|---|---|
| Landscape, one speaker | `smart` (= crop, auto pan) | Finds the face in every shot and follows it across cuts |
| Landscape, film or wide scene | `movie` | Full picture in a band, title on top, captions below: the "movie edit" look |
| Landscape, speaker always on one side | `crop --pan left` / `right` / `0.3` | Fixed crop position |
| Landscape, no faces, wide action | `blur` | Whole picture over a blurred copy |
| Portrait already | `smart` | Kept full-frame, centred |
| Two people | `smart` follows whoever's in shot; for side-by-side podcasts use `movie` | |

Safe zones on 1080×1920: keep text inside x 60–940, y 220–1500. Avoid the top 220 px, the bottom 420 px and the right 140 px (app buttons).

## 5. Captions and emoji

- 1–3 words per chunk, at most 16 characters, word-timed. Never over a face.
- Styles: `bold` (white, yellow active word), `boxed` (black box), `cinema` (clean subs for movie layout), `neon`.
- Emoji: at most one per chunk and about one every 3–5 s, only where it adds meaning (💰 money, 😂 joke, 🤯 surprise, 🌙 bedtime). In colour, never as text glyphs.
- Kids content: big, calm, high-contrast, slower chunks, no scary emoji.

## 6. Audio

Voice at −14 LUFS integrated, true peak −1 dBTP. Music ducked 12–18 dB under speech, royalty-free or owned only. 2–4 sound effects at most (whoosh on cuts, pop on captions). Kids bedtime content: soft music, no sudden sounds.

## 7. Run it (repo pipeline)

```bash
# 1) transcribe once, 2) you write the plan (moments, hooks, titles), 3) render
python main.py clipping --source long.mp4 --transcribe-only
python main.py clipping --source long.mp4 --plan-file plan.json --layout smart --caption bold
python main.py clipping --source film.mp4 --plan-file plan.json --layout movie --caption cinema
python main.py clipping --source talk.mp4 --plan-file plan.json --layout crop --pan left --no-emoji
```
Each clip in `plan.json` can override `layout`, `pan`, `caption` and `emoji`. In the app: AI clipping → choose a reel template (movie, talking head, podcast, story, motivation, funny, tips, kids).

## 8. QC before handing over (look at frames, don't assume)

- [ ] First frame is the hook; no "so/and" opener; the hook is readable in 1.5 s.
- [ ] Face stays in frame through every shot; no black bars except in movie layout.
- [ ] Captions are in sync, inside safe zones, not covering faces; emoji in colour and sparse.
- [ ] The payoff is in; the ending loops; length 20–60 s.
- [ ] Audio levels even; music is licensed; no clipped words at the cuts.
- [ ] Title under 60 characters, 3–5 hashtags, description written for the platform.
- [ ] Rights confirmed. Kids content passes Made-for-Kids rules.

More detail, per content type: `references/recipes.md`.
