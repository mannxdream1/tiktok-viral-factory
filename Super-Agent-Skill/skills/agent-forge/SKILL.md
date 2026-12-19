---
name: agent-forge
description: Multiplies the MmannXdream team. Designs and creates new Claude Code subagents (.claude/agents/*.md) for whatever the project needs, from management to posting, editing, research, QA or automation, and wires them under the super agent. Use when the user asks to create, add, hire, spawn or multiply agents, wants "an agent that does X", asks which agents the team is missing, or brings agent files exported from the app's Super AI Core Task page.
---

# Agent Forge

Builds a new agent the way the best team leads hire: one clear job, the tools it needs and no more, rules it can't break, and a boss it reports to (MmannXdream).

## Steps

1. **Understand the job.** From the user's words get: what the agent does, how often, what it produces, and what it must never do. Ask only what you can't infer, in one message. If they gave an app export (`mmannxdream-agents.zip` or `*.md` from the Super AI Core Task page), use those files as the brief.
2. **Check the team first.** List `.claude/agents/` and `Super-Agent-Skill/studio/.claude/agents/`. If an existing agent already owns the job, extend that agent instead of making a duplicate, and say so.
3. **Pick a template** from `references/templates.md` (16 roles: social manager, Instagram publisher, YouTube SEO, community, video editor, reels clipper, thumbnail, scriptwriter, analytics, project manager, brand guardian, trend scout, kids safety, music, localization, automation, sponsorship). Adapt it; don't copy it blindly.
4. **Write the agent** with the script (it validates the name, the frontmatter and the tools):
   ```bash
   python3 SKILL_DIR/scripts/forge_agent.py --name "Instagram Publisher" \
     --description "Prepares and schedules approved reels for Instagram: caption, hashtags, cover, time." \
     --tools "Read, Write, Edit, Grep, Glob" --role "…" --rule "Never posts without the owner's approval" --rule "…" \
     --out .claude/agents            # or Super-Agent-Skill/studio/.claude/agents for content roles
   ```
   `--dry-run` prints the file without writing it.
5. **Wire it in.** Add one line for the new agent to the routing table of the team that owns it (`Super-Agent-Skill/studio/CLAUDE.md` for content, `ops/OPS.md` for tech). Then run `bash Super-Agent-Skill/build.sh` so the bundle has it.
6. **Prove it works.** Give it one small real task through the Agent tool and check the result against its rules. Report the file path, what the agent owns, and that test.

## Rules for a great agent

- **One job, in the description.** The description is how Claude decides when to call it, so lead with the verb and the output ("Writes…", "Checks…", "Schedules…"), then say when to use it.
- **Least tools.** Content roles: `Read, Write, Edit, Grep, Glob`. Add `Bash` only for agents that run tools, and `WebFetch, WebSearch` only for research roles. Never give a posting or payment agent the power to act without approval.
- **Hard rules, 3 to 6:** owner approval before posting, deleting, spending money or emailing outside; rights first (no reposting others' content); Made-for-Kids compliance for kids content; never ask for or store passwords; report to MmannXdream with evidence.
- **Clear hand-offs:** say who gives it work and who it passes results to.
- **Name:** lowercase-hyphen file name, 2–4 words, role not person ("reels-clipper", not "bob").
- **No secrets in agent files**, ever. Keys live in the owner's environment.

## Multiplying for a project

When the user asks "what agents do we need for X", map the work into stages (plan → make → check → publish → measure), find the stages nobody owns, and propose at most 3 new agents with one line each. Create them after the user agrees.
