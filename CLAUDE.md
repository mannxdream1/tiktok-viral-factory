# Project memory

Read this first in any session that opens this repository.

## What lives here
- **Video pipeline** (Python): faceless product videos, clipping long videos into reels, batch runs, an MCP server. Entry point `main.py`; details in README.md and plan.md.
- **`skill/tiktok-video-factory/`**: the shareable Claude Code skill built from this pipeline (`skill/build_skill.sh` makes `dist/tiktok-video-factory.zip`).
- **`studio/`**: the MmannXdream content studio. MmannXdream coordinates 7 teams (`studio/.claude/agents/`) using `studio/CLAUDE.md`. The thumbnail renderer is in `studio/tools/thumbnail/`.
- **`.claude/agents/` + `ops/`**: the 20-agent tech team that maintains this repo. Rules are in `ops/OPS.md` and lessons in `ops/LEARNINGS.md`. A scheduled task runs a health check every 6 hours and pushes fixes as PRs.
- **`skills-registry/`**: every skill this setup uses, pinned to reviewed versions. `bash skills-registry/install_all.sh` restores them all.

## Standing rules
- **Persist work:** cloud workspaces are wiped. Push verified work to this repo (`origin` = the owner's fork) promptly.
- **Owner approval:** changes reach `main` only when the owner merges a PR. Agents never merge.
- **No credentials in chat or files:** never ask for, store or use passwords. Use official OAuth or API keys that the owner sets in their own environment.
- **Originality and rights:** no reposting other creators' content without permission. Kids' content is "Made for Kids"-compliant.
- **Learning:** read `ops/LEARNINGS.md` (tech) and `studio/brand/learnings.md` (content) before working. Propose new lessons through the "Team learnings" PR.
