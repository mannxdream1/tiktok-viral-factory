# Skills registry

Every Claude Code skill this setup uses, with the exact version that was reviewed and tested. To restore all of them on a new machine or session, run:

```bash
bash Super-Agent-Skill/install.sh          # installs into ~/.claude/skills
```

| Skill | What it does | Source | Pinned commit | Reviewed |
|---|---|---|---|---|
| `tiktok-video-factory` | Product videos, faceless TikToks, clipping long videos into reels | this repo (`skill/`), bundled in `Super-Agent-Skill/skills/` | this branch | Built and tested here |
| `social-post` | Facebook, Instagram, Threads, YouTube and X post writing, comment replies, results tracking (mostly Chinese) | Hao0321/claude-skill-social-post | `a4832ae` | Its own self-tests pass |
| `create-viral-content` | Hooks, titles, thumbnails text, platform rules, AI-tell removal | aaaronmiller/create-viral-content | `aba6705` | Instructions only |
| `wtf` (fetched, not bundled: no license) | Pre-launch and pre-commit project audit | noobnooc/agent | `1f594b5` | Instructions only |
| `better-codex` (fetched, not bundled: no license) | Good-practice rules for coding work | noobnooc/agent | `1f594b5` | Instructions only |
| `frontend-slides` | Animated HTML slide decks, PowerPoint conversion | zarazhangrui/frontend-slides | `9906a34` | Scripts read: deploy goes to Vercel only after your own login |
| `anatomy` | Interactive isometric explainer diagrams | wheresryan22/anatomy | `1482e84` | Scripts read: publishing to its gallery only after a typed confirmation |

The MmannXdream studio (7 content teams plus the thumbnail renderer) lives in `Super-Agent-Skill/studio/`, and the super agent's own instructions are in `Super-Agent-Skill/SKILL.md`. The 20-agent tech team lives in `.claude/agents/` with its rules in `ops/OPS.md`.

## Why pinned commits
A skill is instructions Claude follows. Installing a newer version unreviewed would let someone else's change steer the agents. The **upstream-watcher** checks these sources and proposes version bumps as a pull request, with a summary of what changed, for you to approve.
