# Project memory

Read this first in any session that opens this repository.

## What lives here
- **Video pipeline** (Python): faceless product videos, clipping long videos into reels, batch runs, an MCP server. Entry point `main.py`; details in README.md and plan.md.
- **`skill/tiktok-video-factory/`**: the shareable Claude Code skill built from this pipeline (`skill/build_skill.sh` makes `dist/tiktok-video-factory.zip`).
- **`Super-Agent-Skill/studio/`**: the MmannXdream content studio. MmannXdream coordinates 7 teams (`Super-Agent-Skill/studio/.claude/agents/`) using `Super-Agent-Skill/studio/CLAUDE.md`. The thumbnail renderer is in `Super-Agent-Skill/studio/tools/thumbnail/`.
- **`.claude/agents/` + `ops/`**: the 20-agent tech team that maintains this repo. Rules are in `ops/OPS.md` and lessons in `ops/LEARNINGS.md`. A scheduled task runs a health check every 6 hours and pushes fixes as PRs.
- **`Super-Agent-Skill/`**: everything MmannXdream has learned in one installable folder: the super-agent skill, the studio, a copy of the tech team, and every skill (pinned in `Super-Agent-Skill/registry/SKILLS.md`). `bash Super-Agent-Skill/install.sh` restores them all. After changing a skill or agent, run `bash Super-Agent-Skill/build.sh`.

## Standing rules
- **Persist work:** cloud workspaces are wiped. Push verified work to this repo (`origin` = the owner's fork) promptly.
- **Owner approval:** changes reach `main` only when the owner merges a PR. Agents never merge.
- **No credentials in chat or files:** never ask for, store or use passwords. Use official OAuth or API keys that the owner sets in their own environment.
- **Originality and rights:** no reposting other creators' content without permission. Kids' content is "Made for Kids"-compliant.
- **Learning:** read `ops/LEARNINGS.md` (tech) and `Super-Agent-Skill/studio/brand/learnings.md` (content) before working. Propose new lessons through the "Team learnings" PR.
