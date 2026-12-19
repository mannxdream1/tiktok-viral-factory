# Super-Agent-Skill

Everything MmannXdream has learned, in one folder: the super agent, its 7-team content studio, the 20-agent tech team with its lessons, and every skill it uses.

## Install (Claude Code)
```bash
bash Super-Agent-Skill/install.sh        # into ~/.claude/skills
```
Then restart Claude Code and say, for example: *"MmannXdream, start a project: a 3-minute bedtime story for ages 2-5, plus 2 Shorts."*

For videos, run this one-time setup (needs Python 3.10+ and FFmpeg): `bash ~/.claude/skills/tiktok-video-factory/scripts/setup.sh`. For thumbnails, run this once (needs Node 18+): `cd ~/.claude/skills/super-agent/studio/tools/thumbnail && npm install && npx playwright install chromium`.

## What's inside
| Path | What |
|---|---|
| `SKILL.md` | The super agent: routing table, rules, learning loop |
| `studio/` | The MmannXdream content studio: 7 team agents, workflow, templates, brand memory, thumbnail renderer |
| `tech-team/` | Copy of the 20 tech-team agents, `OPS.md` rules and `LEARNINGS.md`. The live copies run from this repo's `.claude/agents/` and `ops/`. |
| `skills/` | Bundled skills: tiktok-video-factory (ours), social-post, create-viral-content, frontend-slides, anatomy (all MIT) |
| `registry/SKILLS.md` | Every skill with the exact reviewed version |
| `memory/` | Long-term memory tool: PostgreSQL / Supabase migration, `mem.py`, `start.sh`. Your backups go in `memory/backup/`, which is kept private (never pushed to public repos). |
| `knowledge/` | Your private project history and handbook. Kept local or in a private repo, never pushed to public repos. |
| `install.sh` | Installs all of the above. It also downloads **wtf** and **better-codex** from their author: they have no license, so they aren't bundled. |
| `build.sh` | Maintainers only: rebuilds `skills/` and `tech-team/` from their sources at the pinned versions |

## Credits
social-post © Hao0321 contributors (MIT) · create-viral-content by aaaronmiller (MIT) · frontend-slides © Zara Zhang (MIT) · anatomy © Ryan / wheresryan22 (MIT) · wtf and better-codex by noobnooc (fetched, not redistributed). Each bundled skill keeps its own license file where it ships one.
