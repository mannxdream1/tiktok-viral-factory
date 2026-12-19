#!/usr/bin/env python3
"""Write a Claude Code subagent file (.claude/agents/<name>.md) with checked frontmatter."""
import argparse, pathlib, re, sys

ALLOWED = {"Read", "Write", "Edit", "Bash", "Grep", "Glob", "WebFetch", "WebSearch", "NotebookEdit", "Agent"}
BASE_RULES = ["Report results to MmannXdream (the super agent) with evidence",
              "Ask the owner before posting, deleting, spending money or contacting anyone outside",
              "Never ask for, store or use passwords; keys stay in the owner's environment"]


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:40]


def build(a):
    name = slug(a.name)
    if not name or len(name.split("-")) > 6:
        sys.exit("name: use 1-6 words, e.g. 'Instagram Publisher'")
    desc = " ".join(a.description.split())
    if len(desc) < 20 or "\n" in desc:
        sys.exit("description: one line that says what it does and when to use it")
    tools = [t.strip() for t in a.tools.split(",") if t.strip()]
    bad = [t for t in tools if t not in ALLOWED and not t.startswith("mcp__")]
    if bad:
        sys.exit("unknown tools: " + ", ".join(bad))
    rules = list(dict.fromkeys(a.rule + BASE_RULES))
    body = [f"---\nname: {name}\ndescription: {desc}\ntools: {', '.join(tools)}\n---",
            (a.role or desc).strip(), ""]
    if a.owns:
        body += [f"You own: {a.owns.strip()}", ""]
    body += ["Rules:"] + [f"- {r}" for r in rules]
    if a.skills:
        body += ["", "Skills to use: " + ", ".join(a.skills)]
    return name, "\n".join(body) + "\n"


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--name", required=True)
    p.add_argument("--description", required=True)
    p.add_argument("--tools", default="Read, Write, Edit, Grep, Glob")
    p.add_argument("--role", default="")
    p.add_argument("--owns", default="")
    p.add_argument("--rule", action="append", default=[])
    p.add_argument("--skills", nargs="*", default=[])
    p.add_argument("--out", default=".claude/agents")
    p.add_argument("--force", action="store_true", help="overwrite an existing agent")
    p.add_argument("--dry-run", action="store_true")
    a = p.parse_args()
    name, text = build(a)
    if a.dry_run:
        print(text, end="")
        return
    out = pathlib.Path(a.out) / f"{name}.md"
    if out.exists() and not a.force:
        sys.exit(f"{out} already exists: extend that agent, or pass --force")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(text)
    print(out)


if __name__ == "__main__":
    main()
