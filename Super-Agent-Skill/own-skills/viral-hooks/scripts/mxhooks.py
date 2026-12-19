#!/usr/bin/env python3
"""mxhooks: scroll-stopping social media hooks, from the "Viral Hook Generator" prompts.

  mxhooks gen "a bedtime story app for toddlers" --mode viral --audience "tired parents" --kid-safe
  mxhooks prompt "a focus app" --mode pro          # the filled prompt, to paste into any AI
  mxhooks check "The $0 app that doubled my income 🤯"   # length, tone and claim checks
  mxhooks modes

Modes: quick (5 tactics), viral (TikTok/Reels/Shorts, 2 hooks x 5 psychological combinations),
genz (lowercase, user-voiced app hooks), pro (LinkedIn / X / Facebook, 2 x 5 professional combinations).

AI: --ai auto uses the first of these that is set up: GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY
(free tiers), or the `claude` command. Keys are read from the environment only, never stored.
With none (or --ai none) it writes hooks from built-in templates, offline and free.
Standard library only.
"""
import argparse, json, os, random, re, shutil, subprocess, sys, urllib.request

MODES = {
    "quick": "5-10 hooks with five tactics: problem/solution, urgency & FOMO, relatability & POV, emotional language, community focus",
    "viral": "10 hooks for TikTok, Reels and Shorts: 2 each of Curiosity x Question, FOMO x Problem-Solution, Social proof x Bold claim, Aspiration x 1st-person story, Identity x Problem-Solution",
    "genz": "5-10 lowercase, user-voiced hooks for an app: direct commands, in-group proof, discovery flex, simple affirmations",
    "pro": "10 hooks for LinkedIn, X and Facebook: 2 each of Authority x Insight, Value x How-to, Curiosity x Question, Pain point x Solution, Urgency x Data",
}
COMBOS = {
    "viral": ["Curiosity x Question", "FOMO/Urgency x Problem-Solution", "Social Proof x Bold/Contrarian Claim", "Emotional Arousal (Aspiration) x 1st-Person Story", "Relatability/Identity x Problem-Solution"],
    "pro": ["Authority/Credibility x Personal Insight/Story", "Value Proposition x How-To/Guide", "Professional Curiosity x Insightful Question", "Relatability (Pain Point) x Problem-Solution", "Urgency (Professional FOMO) x Statistic/Data Point"],
    "quick": ["Problem/Solution", "Urgency & FOMO", "Relatability & POV", "Emotional & Hyperbolic Language", "Community & In-Group Focus"],
    "genz": ["Direct & Urgent Command", "In-Group Social Proof", "Discovery Flex", "Simple Emotional Affirmation", "Minimalist & Authentic Voice"],
}
KID_SAFE_RULES = ("KID-SAFE (Made for Kids channel): write to PARENTS, never to children. No profanity or censored swearing, "
                  "no fear, shame or FOMO aimed at kids, no shouting ALL CAPS, at most one gentle emoji, no invented results, "
                  "statistics or testimonials. Warm, calm, honest.")

# ---------- prompts (from the guide, filled in) ----------
def ctx_block(a):
    L = [f"*   Core Message/Content Summary: {a.topic}"]
    if a.product: L.append(f"*   Product/Service: {a.product}")
    L.append("*   Target Audience:")
    if a.audience: L.append(f"    *   Who: {a.audience}")
    if a.pain: L.append(f"    *   Pain Points: {a.pain}")
    if a.goal: L.append(f"    *   Aspirations: {a.goal}")
    if a.cta: L.append(f"*   Desired Action (CTA): {a.cta}")
    if a.platform: L.append(f"*   Platform: {a.platform}")
    return "\n".join(L)

def build_prompt(a):
    n = a.count
    extra = []
    if a.kid_safe: extra.append(KID_SAFE_RULES)
    if a.max_words: extra.append(f"Keep each hook under {a.max_words} words.")
    if a.voice: extra.append(f"Brand voice: {a.voice}.")
    extra.append("Only make claims that are true for this topic; do not invent numbers, results or testimonials.")
    if a.mode == "quick":
        L = [f"Your task is to take my input and generate {n} short, punchy hooks designed to stop scrolling and maximize engagement.", "", "Apply these proven viral tactics:",
             "1. Problem/Solution: identify a core pain point and frame it as a problem the content solves (\"The real reason you [have a problem]...\").",
             "2. Urgency & FOMO: scarcity or discovering a secret (\"...and I'm JUST now finding this out??\", \"who was gonna tell me...\").",
             "3. Relatability & POV: first person (\"POV: you...\", \"me explaining to my friends...\", a hyper-specific situation).",
             "4. Emotional & Hyperbolic Language: dramatic openers (\"HELP\", \"LITERALLY\") and emojis for emphasis.",
             "5. Community & In-Group Focus: address a specific niche directly.", *extra, "", f"Topic: {a.topic}"] + ([f"Audience: {a.audience}"] if a.audience else []) + ["", "Output: a numbered list, one hook per line, each followed by the tactic in brackets."]
        return "\n".join(L)
    if a.mode == "genz":
        app = a.app or a.product or subject(a.topic)
        L = ["Here is the topic/app to create hooks for:", a.topic + (f" (app name: {app})" if a.app else ""), "",
             "You are a Gen Z social media content creator, an expert in making viral, low-fi hooks and captions for apps on TikTok. Your tone is extremely casual, direct, and authentic, using lowercase letters, slang, and expressive emojis.", "",
             f"Generate {n} very short, punchy hooks that feel like they were written by a real user. Apply:",
             f"1. Direct & Urgent Commands (\"download {app} now\", \"u need this app\").", f"2. In-Group Social Proof (\"{app} is our new group chat\"), @-mention the app.",
             "3. The \"Discovery\" Flex (\"how did I not know about this?!\").", "4. Simple Emotional Affirmations.", "5. Minimalist & Authentic Voice (lowercase, slang, emotional shorthand).", *extra, "",
             "Output: a numbered list, one hook per line, each followed by the tactic in brackets."]
        return "\n".join(L)
    combos = COMBOS[a.mode]; per = max(1, -(-n // len(combos)))
    role = ("Act as a world-class viral marketing copywriter and neuromarketing expert. Your expertise lies in crafting short, powerful hooks for social media content (TikTok, Instagram Reels, YouTube Shorts) that are psychologically optimized to stop scrolling, drive engagement, and encourage sharing."
            if a.mode == "viral" else
            "Act as an expert B2B and B2C content strategist and copywriter. Your specialization is crafting engaging, value-driven hooks for professional and community-oriented social networks like LinkedIn and Facebook. You establish authority, build trust and encourage thoughtful discussion; avoid slang and clickbait.")
    lim = "concise (ideally under 15 words) and tailored for a fast-paced social media feed" if a.mode == "viral" else "tailored for a professional, substantive environment"
    L = ["1. ROLE:", role, "", "2. CONTEXT:", ctx_block(a), "", "3. OBJECTIVE:", f"Generate {per * len(combos)} unique, high-performance hooks based on the provided context. The hooks should be {lim}.", "",
         "4. CONSTRAINTS & INSTRUCTIONS:", f"Generate {per} hook(s) for each of these combinations:"] + [f"*   Combination {i + 1}: {c}" for i, c in enumerate(combos)] + extra + ["",
         "5. OUTPUT FORMAT:", f"A numbered list. For each hook, state the combination it uses, e.g. \"Hook 1 ({combos[0]}): ...\"."]
    return "\n".join(L)

# ---------- AI backends (free tiers; keys from the environment only) ----------
def _post(url, body, headers, timeout=60):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"Content-Type": "application/json", **headers})
    with urllib.request.urlopen(req, timeout=timeout) as r: return json.loads(r.read().decode())

def ai_gemini(p):
    k = os.environ["GEMINI_API_KEY"]; m = os.environ.get("MXHOOKS_GEMINI_MODEL", "gemini-2.0-flash")
    d = _post(f"https://generativelanguage.googleapis.com/v1beta/models/{m}:generateContent", {"contents": [{"parts": [{"text": p}]}]}, {"x-goog-api-key": k})
    return "".join(x.get("text", "") for x in d["candidates"][0]["content"]["parts"])
def ai_openai_like(url, key, model, p):
    d = _post(url, {"model": model, "messages": [{"role": "user", "content": p}], "temperature": 0.9}, {"Authorization": "Bearer " + key})
    return d["choices"][0]["message"]["content"]
def ai_groq(p): return ai_openai_like("https://api.groq.com/openai/v1/chat/completions", os.environ["GROQ_API_KEY"], os.environ.get("MXHOOKS_GROQ_MODEL", "llama-3.3-70b-versatile"), p)
def ai_openrouter(p): return ai_openai_like("https://openrouter.ai/api/v1/chat/completions", os.environ["OPENROUTER_API_KEY"], os.environ.get("MXHOOKS_OPENROUTER_MODEL", "meta-llama/llama-3.3-70b-instruct:free"), p)
def ai_claude(p):
    r = subprocess.run(["claude", "-p", p], capture_output=True, text=True, timeout=180)
    if r.returncode: raise RuntimeError(r.stderr.strip() or "claude failed")
    return r.stdout
BACKENDS = [("gemini", "GEMINI_API_KEY", ai_gemini), ("groq", "GROQ_API_KEY", ai_groq), ("openrouter", "OPENROUTER_API_KEY", ai_openrouter), ("claude", None, ai_claude)]
def available():
    return [n for n, env, _ in BACKENDS if (os.environ.get(env) if env else shutil.which("claude"))]

def parse_list(text, combos):
    out = []
    for line in text.splitlines():
        m = re.match(r"\s*(?:\d+[.)]|[-*•])\s*(.+)", line)
        if not m: continue
        s = m.group(1).strip().strip("*").strip()
        tag = ""
        m2 = re.match(r"(?:\*\*)?Hook\s*\d+\s*\(([^)]+)\)\s*:?\s*(?:\*\*)?\s*:?\s*(.+)", s, re.I)
        if m2: tag, s = m2.group(1).strip(), m2.group(2).strip()
        m3 = re.match(r"(.+?)\s*[\[(]([^\])]{3,60})[\])]\s*$", s)
        if m3 and not tag and any(w.lower() in m3.group(2).lower() for c in combos for w in c.split()[:1]): s, tag = m3.group(1), m3.group(2)
        s = s.strip().strip('"“”').strip()
        if len(s) > 3: out.append({"hook": s, "tactic": tag})
    return out

# ---------- offline templates ----------
T = {
 "viral": {
  "Curiosity x Question": ["Why does nobody talk about {topic_s}?", "What if {pain_s} was never your fault?", "What do {aud} know about {topic_s} that you don't?"],
  "FOMO/Urgency x Problem-Solution": ["Still {pain_s}? Stop. Do this instead.", "{aud_c}: fix {pain_s} before the week is out.", "You're running out of excuses for {pain_s}."],
  "Social Proof x Bold/Contrarian Claim": ["{aud_c} are quietly switching to {topic_s}. Here's why.", "Unpopular opinion: {pain_s} isn't the real problem.", "Everyone's doing {topic_s} wrong. This is the fix."],
  "Emotional Arousal (Aspiration) x 1st-Person Story": ["I almost gave up on {goal_s}. Then I found {topic_s}.", "The night {topic_s} changed everything for me ✨", "I stopped {pain_s}. Here's what happened next."],
  "Relatability/Identity x Problem-Solution": ["{aud_c}, this one's for you: {pain_s}, solved.", "If {pain_s} sounds like you, watch this.", "POV: {pain_s} finally stops."],
 },
 "quick": {
  "Problem/Solution": ["The real reason you're {pain_s}…", "Forget the old way. Do {topic_s} instead."],
  "Urgency & FOMO": ["…and I'm JUST now finding out about {topic_s}??", "who was gonna tell me about {topic_s}?! 😱"],
  "Relatability & POV": ["POV: you finally stop {pain_s}", "me explaining {topic_s} to my friends for the 10th time"],
  "Emotional & Hyperbolic Language": ["HELP. {topic_s_c} actually works 😭", "LITERALLY obsessed with {topic_s} ✨"],
  "Community & In-Group Focus": ["{aud_c}, you need {topic_s} in your life", "for the {aud} who are tired of {pain_s}"],
 },
 "genz": {
  "Direct & Urgent Command": ["u need {app} rn", "download {app} now. thank me later 🫶"],
  "In-Group Social Proof": ["{app} is our new group chat fr", "only doing it if it's a {app} invite 🥹"],
  "Discovery Flex": ["how did i not know about {app}?!", "q: how'd u do that? a: {app} ofc"],
  "Simple Emotional Affirmation": ["{goal_s} hits different with {app} 🥹", "this one's for {for_aud} 🫶"],
  "Minimalist & Authentic Voice": ["no bc {app} is it", "{app}. iykyk 🤷‍♀️"],
 },
 "pro": {
  "Authority/Credibility x Personal Insight/Story": ["What years of {topic_s} taught me about {pain_s}.", "I've watched teams struggle with {pain_s}. Here's what worked."],
  "Value Proposition x How-To/Guide": ["How to stop {pain_s}: a simple framework.", "A practical guide to {topic_s} for {aud}."],
  "Professional Curiosity x Insightful Question": ["Behind {pain_s}: a people problem, or a process problem?", "What would change if your team treated {topic_s} as a priority?"],
  "Relatability (Pain Point) x Problem-Solution": ["If {pain_s} is costing your team time, start here.", "Most {aud} accept {pain_s}. You don't have to."],
  "Urgency (Professional FOMO) x Statistic/Data Point": ["The data on {topic_s} is hard to ignore. [add your source]", "[Your number]% of {aud} face {pain_s}. Here's the response."],
 },
}
KID_T = {
 "Curiosity x Question": ["What makes a bedtime story calm enough for sleepy eyes? 🌙", "Why do little ones ask for the same story every night?"],
 "Problem/Solution": ["Bedtime running long? Try a slow, gentle story instead.", "A calmer way to end the day: {topic_s}."],
 "FOMO/Urgency x Problem-Solution": ["Tonight's bedtime, made a little softer: {topic_s}.", "Long bedtimes? Here's a gentle wind-down to try tonight."],
 "Social Proof x Bold/Contrarian Claim": ["Bedtime doesn't need more screens. It needs a slower story.", "The calmest part of the day can be the last ten minutes."],
 "Emotional Arousal (Aspiration) x 1st-Person Story": ["The story we made for our sleepiest nights 🌙", "We wanted bedtime to feel like a hug. So we made this."],
 "Relatability/Identity x Problem-Solution": ["For parents doing bedtime on their last bit of energy: this one's for you.", "Parents of little night owls, here's a gentle story for tonight."],
}
def subject(topic):
    """The core noun phrase of a topic: no leading article, cut before 'that/which/for/to/with...', at most 5 words."""
    t = re.sub(r"^(a|an|the)\s+", "", topic.strip().rstrip(".!"), flags=re.I)
    t = re.split(r"\s+(?:that|which|who|where|for|to|with|so|because|during|while)\s+", t, maxsplit=1)[0]
    w = t.split(); return " ".join(w[:5]) if w else topic
def fill(t, a, rnd):
    subj = subject(a.topic); subj = ("this " + subj) if re.match(r"^(a|an)\s", a.topic.strip(), re.I) else subj; aud = (a.audience or ("parents" if a.kid_safe else "people")).strip()
    pain = (a.pain or f"struggling with {subj}").strip(); goal = (a.goal or "better results").strip()
    d = {"topic_s": subj, "topic_s_c": subj[:1].upper() + subj[1:], "aud": aud, "aud_c": aud[:1].upper() + aud[1:], "pain_s": pain, "goal_s": goal, "app": a.app or a.product or subj,
         "for_aud": f"the {aud}" if a.audience else "the group chat"}
    return t.format(**d)

def offline(a):
    rnd = random.Random(a.seed); combos = COMBOS[a.mode]; out = []
    per = max(1, -(-a.count // len(combos)))
    lists = []
    for c in combos:
        bank = (KID_T.get(c) or KID_T["Problem/Solution"]) if a.kid_safe else T[a.mode][c]
        lists.append([{"hook": fill(t, a, rnd), "tactic": c} for t in rnd.sample(bank, min(per, len(bank)))])
    for r in range(per):   # one from each combination in turn, so a short list still covers them all
        out += [L[r] for L in lists if r < len(L)]
    return out[: a.count]

# ---------- checks ----------
SWEAR = re.compile(r"\b(f\*+ck|f\*\*k|fuck|shit|damn|wtf|bitch|hell)\b", re.I)
HYPE = re.compile(r"\b(CRYING|SOBBING|HELP|SHUT UP|LITERALLY)\b")
CLAIM = re.compile(r"(\d+\s*%|\b\d+(\.\d+)?x\b|\$\d|\bguarantee(d)?\b|\bproven\b|\b#1\b|\bdoctor|\bscientifically)", re.I)
EMOJI = re.compile("[\U0001F300-\U0001FAFF☀-➿]")
def check(h, a):
    notes = []; w = len(re.findall(r"\b[\w'’-]+\b", h)); lim = a.max_words or (25 if a.mode == "pro" else 15)
    if w > lim: notes.append(f"{w} words: over {lim}")
    if CLAIM.search(h): notes.append("claim or number: make sure it's true and you can show it")
    if "[" in h: notes.append("fill in the bracket before posting")
    if a.kid_safe:
        if SWEAR.search(h): notes.append("kid-safe: swearing")
        if HYPE.search(h) or sum(1 for x in re.findall(r"\b[A-Z]{4,}\b", h)) >= 2: notes.append("kid-safe: shouting / hype")
        if len(EMOJI.findall(h)) > 1: notes.append("kid-safe: more than one emoji")
        if re.search(r"\b(kids?|children|toddlers?)\b,?\s+(you|u)\b|\bhey kids\b", h, re.I): notes.append("kid-safe: speaks to children; write to parents")
    elif SWEAR.search(h) and a.mode == "pro": notes.append("swearing on a professional network")
    return {"words": w, "notes": notes}

# ---------- CLI ----------
def common(p):
    p.add_argument("topic", help="topic, product or idea"); p.add_argument("--mode", choices=list(MODES), default="viral")
    p.add_argument("--audience"); p.add_argument("--pain", help="their pain point"); p.add_argument("--goal", help="what they want"); p.add_argument("--cta")
    p.add_argument("--product"); p.add_argument("--app", help="app name (genz mode)"); p.add_argument("--platform"); p.add_argument("--voice", help="brand voice")
    p.add_argument("--count", type=int, default=10); p.add_argument("--max-words", type=int); p.add_argument("--kid-safe", action="store_true", help="Made-for-Kids rules: write to parents, no swearing, hype or invented claims")
def main(argv=None):
    ap = argparse.ArgumentParser(prog="mxhooks", description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    g = sub.add_parser("gen", help="write hooks"); common(g)
    g.add_argument("--ai", default="auto", help="auto | none | gemini | groq | openrouter | claude"); g.add_argument("--json", action="store_true"); g.add_argument("--seed", type=int)
    pr = sub.add_parser("prompt", help="print the filled prompt to paste into any AI"); common(pr)
    ck = sub.add_parser("check", help="check hooks (arguments, or one per line on stdin)"); ck.add_argument("hooks", nargs="*"); ck.add_argument("--mode", default="viral", choices=list(MODES)); ck.add_argument("--kid-safe", action="store_true"); ck.add_argument("--max-words", type=int)
    sub.add_parser("modes", help="list the modes and AI backends")
    a = ap.parse_args(argv)
    if a.cmd == "modes":
        for k, v in MODES.items(): print(f"{k:6} {v}")
        print("\nAI ready here:", ", ".join(available()) or "none (offline templates; or use `mxhooks prompt` with any AI)"); return 0
    if a.cmd == "prompt": print(build_prompt(a)); return 0
    if a.cmd == "check":
        hs = a.hooks or [l.strip() for l in sys.stdin if l.strip()]; bad = 0
        for h in hs:
            r = check(h, a); bad += bool(r["notes"]); print(("⚠ " if r["notes"] else "✓ ") + h + (f"\n    {'; '.join(r['notes'])}" if r["notes"] else ""))
        return 1 if bad else 0
    # gen
    hooks, via = None, "templates (offline)"
    names = available() if a.ai == "auto" else ([] if a.ai == "none" else [a.ai])
    for n in names:
        fn = dict((x, f) for x, _, f in BACKENDS).get(n)
        if not fn: print(f"unknown AI: {n}", file=sys.stderr); return 2
        try:
            got = parse_list(fn(build_prompt(a)), COMBOS[a.mode])
            if got:
                order = list(dict.fromkeys(h["tactic"] for h in got)); groups = [[h for h in got if h["tactic"] == t] for t in order]
                rr = [g[i] for i in range(max(map(len, groups))) for g in groups if i < len(g)]   # one per combination in turn
                hooks, via = rr[: a.count], n; break
        except Exception as e:
            print(f"[{n}] didn't answer ({str(e)[:120]}); trying the next option", file=sys.stderr)
    if hooks is None: hooks = offline(a)
    for h in hooks: h.update(check(h["hook"], a))
    if a.kid_safe: hooks = [h for h in hooks if not any(n.startswith("kid-safe") for n in h["notes"])] or hooks
    if a.json: print(json.dumps({"topic": a.topic, "mode": a.mode, "via": via, "kid_safe": a.kid_safe, "hooks": hooks}, ensure_ascii=False, indent=2)); return 0
    print(f"{len(hooks)} hooks · {a.mode} · via {via}{' · kid-safe' if a.kid_safe else ''}\n")
    for i, h in enumerate(hooks, 1):
        print(f"{i:2}. {h['hook']}" + (f"   [{h['tactic']}]" if h["tactic"] else ""))
        if h["notes"]: print(f"    ⚠ {'; '.join(h['notes'])}")
    if via.startswith("templates"): print("\nTip: set GEMINI_API_KEY or GROQ_API_KEY (free) for AI-written hooks, or paste `mxhooks prompt ...` into any AI.")
    print("Test 2-3 hooks per video and keep what your own analytics say works.")
    return 0

if __name__ == "__main__":
    sys.exit(main())
