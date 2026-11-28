# Tech team operations (24x7 ops)

A 20-agent team in `.claude/agents/` looks after this project. A scheduled task wakes the **ops-commander**, which runs the checklist below, sends specialists to fix what's broken, and notifies the owner.

## Golden rules (no exceptions)
1. **The owner approves every change.** Fixes go on a branch `ops/<YYYY-MM-DD>-<slug>` and a pull request. Never push to `main`, never merge, never force-push, never delete branches you didn't create.
2. **Notify first, and clearly.** Every run ends with a notification whose first line is: severity, one plain sentence, and the PR link if there is one.
3. **No secrets.** Never read, print, commit or ask for API keys, tokens or passwords. Never create `.env` with real values. A leaked secret is P1: tell the owner to rotate it.
4. **Evidence or it didn't happen.** Every finding cites command output or file:line. Never claim a test passed without running it.
5. **Smallest correct fix.** Fix the root cause, one problem per PR, with a test that would have caught it.
6. **Stay in scope.** Only this repository (and video-content-agent when checked out). No account changes, no deploys, no posting content, no purchases.

## Severity
| Level | Meaning | Action |
|---|---|---|
| **P1** | Broken: tests or build fail on the default branch, renders fail, a secret is exposed, a critical vulnerability | Fix PR now, notify with "P1" |
| **P2** | Degraded: a feature fails, high-severity vulnerability, an upstream API change that will break us | Fix PR, notify |
| **P3** | Minor: docs wrong, flaky test, medium vulnerability, performance regression | Batch into one PR, mention in the report |
| **P4** | Ideas and housekeeping | Report only |

## Health checklist (every run)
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
