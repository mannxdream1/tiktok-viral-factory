# Team learnings

Every agent reads this before working. Each lesson comes from something that actually happened. Newest first. A lesson becomes a rule only after the owner merges the PR that adds it.

Format: `L-<number> · <date> · <agent(s)>`, then **What happened**, **Why**, and **Rule from now on**.

---

### L-008 · 2026-11-28 · clipping-specialist, ops-commander
**What happened:** Asked to clip 50 reels from another creator's livestream.
**Why it matters:** Reposting someone else's stream draws copyright claims and strikes, which can damage the owner's channels, including the kids' channel.
**Rule from now on:** Before clipping, confirm the owner made the source or has written permission. Otherwise stop and ask.

### L-007 · 2026-11-28 · upstream-watcher, api-integrations-engineer
**What happened:** YouTube served a "Sign in to confirm you're not a bot" page and a Google captcha to the cloud server. yt-dlp failed even after youtube.com was allowed on the network.
**Why:** YouTube blocks data-center IP addresses. Opening the network can't fix that.
**Rule from now on:** Don't depend on downloading from YouTube in cloud runs. Ask for an uploaded file or a pasted transcript. Never use the owner's Google login or cookies.

### L-006 · 2026-11-28 · ci-test-runner, clipping-specialist
**What happened:** huggingface.co, download.pytorch.org, cache.ruby-lang.org and api.github.com (for repos that aren't attached) were blocked by the environment's proxy.
**Why:** The environment's network allowlist.
**Rule from now on:** Report these as environment notes, not project bugs. Tests must not need Whisper model downloads: stub the transcription, as tests/test_pipeline.py does.

### L-005 · 2026-11-28 · mcp-bridge-engineer
**What happened:** `from mcp.server.fastmcp import FastMCP` failed with mcp 2.x.
**Why:** The mcp 2.x SDK renamed FastMCP to `MCPServer` (`mcp.server.mcpserver`), and the client is `mcp.client.client.Client`.
**Rule from now on:** Pin `mcp>=2`. Check the SDK's migration notes before upgrading across a major version.

### L-004 · 2026-11-28 · subtitle-typography, qa-visual-verifier
**What happened:** Three subtitle and overlay bugs reached the first render: two karaoke lines stacked at chunk boundaries (a 50 ms overlap), on-screen text was cut mid-word ("Moistu"), and an emoji rendered as a box.
**Why:** Fixed-length truncation, end-time padding without clamping, and a font with no emoji glyphs.
**Rule from now on:** Clamp each subtitle line to end before the next one starts. Trim text at word boundaries. No emoji in burned-in text unless the font has them. Always check rendered frames by eye.

### L-003 · 2026-11-28 · qa-visual-verifier, skill-packager
**What happened:** In thumbnails, the mascot covered the headline and a CSS pseudo-element drew the moon crescent as a dark disc on new backgrounds. In the vertical layout, the badge collided with the moon.
**Why:** The layout zones overlapped. The crescent was made by painting a disc in the background color, which only works on one background.
**Rule from now on:** Give text and subject zones that don't overlap. Never fake a shape by painting the background color over it. Check every size (YouTube, Shorts, Instagram) and the phone-check sheet.

### L-002 · 2026-11-28 · node-ts-engineer, code-reviewer
**What happened:** 13 tests in video-content-agent failed. 8 came from a mock wrapper that stacked on every test and ignored per-test settings; 5 were tests checking prompt wording that had since changed.
**Why:** Shared mock setup that re-wraps itself, and tests coupled to exact prompt text.
**Rule from now on:** Wrap the class's original method once. Test behavior (parameters, thresholds) rather than exact prose. When updating a stale test, say why in the PR.

### L-001 · 2026-11-27 · ops-commander, all
**What happened:** A whole session of work (4 carousels, templates, a skill zip) was lost when the cloud workspace reset.
**Why:** Nothing had been committed or pushed.
**Rule from now on:** Push work to the owner's GitHub as soon as it's verified. Never leave the only copy in the workspace.
