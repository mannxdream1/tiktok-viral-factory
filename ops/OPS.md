# Tech team operations (24x7 ops)

A 20-agent team in `.claude/agents/` looks after this project. A scheduled task wakes the **ops-commander**, which runs the checklist below, sends specialists to fix what's broken, and notifies the owner.

## Golden rules (no exceptions)
1. **The owner approves every change.** Fixes go on a branch `ops/<YYYY-MM-DD>-<slug>` and a pull request. Never push to `main`, never merge, never force-push, never delete branches you didn't create.
2. **Notify first, and clearly.** Every run ends with a notification whose first line is: severity, one plain sentence, and the PR link if there is one.
3. **No secrets.** Never read, print, commit or ask for API keys, tokens or passwords. Never create `.env` with real values. A leaked secret is P1: tell the owner to rotate it.
4. **Evidence or it didn't happen.** Every finding cites command output or file:line. Never claim a test passed without running it.
5. **Smallest correct fix.** Fix the root cause, one problem per PR, with a test that would have caught it.
6. **Stay in scope.** Only this repository (and video-content-agent when checked out). No account changes, no deploys, no posting content, no purchases.

## Control Center (the owner's app)
When `MX_SERVER_URL` and `MX_AGENT_TOKEN` are configured, every run uses `control-center/agent-client/mx.py`. If they aren't, it exits 3; skip these steps and say so in the report.
1. **First:** `python3 control-center/agent-client/mx.py control`. Exit code 2 means the owner pressed **Emergency Stop** or disabled this agent: stop immediately and take no actions. Reports are still allowed.
2. **Read the owner's messages:** `mx.py messages --ack`. The owner's instructions take priority over this checklist, within the golden rules.
3. **Before any action beyond opening a fix PR**, request approval with `mx.py request` and include what, why, expected result, risks, risk level and rollback. Examples: upgrading a major dependency, changing CI or config, generating files outside the repo, anything touching an external service. Then act only on approvals with status `approved`, on a later run, and record the outcome with `mx.py executed <id> --ok|--failed --summary "..."`.
   - Opening a PR needs no approval, because the PR itself is the approval step.
   - Never request approval for things the golden rules forbid.
4. **Report:** the final summary goes through `mx.py report`. Use severity `urgent` for P1, or for anything waiting on the owner; `update` for P2/P3; `report` when all is healthy.

## Severity
| Level | Meaning | Action |
|---|---|---|
| **P1** | Broken: tests or build fail on the default branch, renders fail, a secret is exposed, a critical vulnerability | Fix PR now, notify with "P1" |
| **P2** | Degraded: a feature fails, high-severity vulnerability, an upstream API change that will break us | Fix PR, notify |
| **P3** | Minor: docs wrong, flaky test, medium vulnerability, performance regression | Batch into one PR, mention in the report |
| **P4** | Ideas and housekeeping | Report only |

## Health checklist (every run)
0. Everyone reads `ops/LEARNINGS.md` first and applies its rules. Skipping a known rule is a review failure.
1. `ci-test-runner`: all test suites and builds.
2. `secrets-guardian`: secret scan.
3. `dependency-auditor`: vulnerabilities and breaking updates.
4. `qa-visual-verifier`: one offline render and a contact sheet.
5. `skill-packager`: rebuild the skill zip, plus a fresh-install smoke test.
6. `upstream-watcher` and `api-integrations-engineer`: upstream and vendor API changes (daily at most).
7. `performance-cost-analyst`: timing compared with the last report.
8. `release-manager`: open ops PRs older than 7 days.

Problems go to their owners (see each agent's description). Every fix passes `code-reviewer` before a PR is opened. `incident-reporter` writes `ops/reports/<date>.md` (committed on the ops branch only when there's a fix PR, otherwise left in the run) and the final notification.

## Setup each run
```bash
python3 -m venv .venv && .venv/bin/pip install -q -r requirements.txt   # ffmpeg must be on PATH
.venv/bin/python -m pytest -q
```

## Learning loop (how the team gets better)
1. **Before work:** every agent reads `ops/LEARNINGS.md`.
2. **After work:** the ops-commander runs a short retrospective. For each real problem found or fixed, and each mistake the team itself made, `incident-reporter` drafts a lesson in the LEARNINGS.md format: what happened, why, and the rule from now on.
3. **Proposal, not self-edit:** lessons are added on the standing branch `ops/learnings` (create it from the checked branch if it doesn't exist) and kept in one open PR titled "Team learnings". You merge it when you agree. Don't open a new PR per lesson. A lesson that repeats an existing one updates that lesson instead.
4. **Agent upgrades:** when a lesson shows an agent's instructions are wrong or missing a step, propose the change to that agent's `.claude/agents/<name>.md` in the same "Team learnings" PR.
5. **Skills:** `upstream-watcher` checks the sources in `Super-Agent-Skill/registry/SKILLS.md` at most once a day. When a source has new commits, it reads the diff and proposes a pinned-version bump in the "Team learnings" PR, with a summary of what changed and any risk. It never installs unreviewed versions.
6. **Keep the bundle in sync:** when a PR changes `.claude/agents/`, `ops/` or the skill, run `bash Super-Agent-Skill/build.sh` in the same PR.
7. **Measure:** `performance-cost-analyst` notes whether a rule worked: the same failure didn't recur, a check got faster. Rules that never trigger in 30 days get flagged for removal.
