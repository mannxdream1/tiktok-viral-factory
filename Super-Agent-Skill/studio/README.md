# MmannXdream content studio for Claude Code

A seven-team content studio: trends and topic research, story and characters, video production, thumbnail design, optimization and branding, and publishing and performance. A coordinator, MmannXdream, runs it. Each team is a Claude Code agent with one job.

## Use
1. Unzip anywhere, e.g. `~/MmannXdream`, and open Claude Code in that folder (`cd ~/MmannXdream && claude`).
2. For video rendering, also install the **tiktok-video-factory** skill (a separate zip).
   For thumbnails, run this once: `cd tools/thumbnail && npm install && npx playwright install chromium` (needs Node.js 18+).
3. Ask, for example: *"MmannXdream, start a project: a 3-minute bedtime story for ages 2-5 for YouTube, plus 2 Shorts cut-downs."*

Claude follows the workflow in `CLAUDE.md`: research → ideas → pick a concept → script and characters → produce → metadata → review gate → publish package → stats → improvement report. Each project gets its own folder in `projects/`.

## Files
- `CLAUDE.md`: the coordinator playbook, workflow and studio rules (originality, kids safety, truth, disclosure, no passwords)
- `.claude/agents/`: the seven teams
- `tools/thumbnail/`: the thumbnail renderer (4 styles, Hindi support, phone-size check) with examples in `examples/`
- `templates/`: team brief, concept scorecard, review checklist, performance report
- `brand/`: voice, character bible and learnings, which grow with each project
- `stats.csv`: log your video stats here; reports use only these numbers

Uploading is manual for now: the publishing team prepares upload-ready packages for each platform.
