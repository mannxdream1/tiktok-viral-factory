# TikTok Viral Factory — Implementation Plan

> Multi-Agent System untuk TikTok Shop Affiliate
> Niche: Beauty & Personal Care (Indonesia)
> Framework: LangGraph + OpenAI Compatible API

---

## Status

| Phase | Description | Status |
|---|---|---|
| 1 | Core infrastructure (settings, LLM, schemas) | ✅ Done |
| 2 | MCP Bridge (Client + Server) | ✅ Done (mcp 2.x `MCPServer`/`Client`) |
| 3 | Tools layer (image search, TTS, FFmpeg, etc) | ✅ Done |
| 4 | 7 Agents (supervisor + 6 workers) | ✅ Done (+ clipper agent) |
| 5 | Workflows (faceless, clipping, batch) | ✅ Done |
| 6 | CLI entry point | ✅ Done (`main.py` + `python -m workflows.*`) |
| 7 | TikTok integration (manual → auto-post) | 🟡 Manual upload package done; auto-post pending |
| 8 | Documentation | ✅ README updated |

---

## Decisions (Locked)

| Decision | Choice | Reason |
|---|---|---|
| Agent count | 7 agents | Separation of concerns — output tidak bias karena context campur |
| Framework | LangGraph (Python) | Supervisor pattern, native streaming, persistence |
| Niche | Beauty & Personal Care | #1 GMV di TikTok Shop Indonesia ($13.1B), commission 15-25% |
| Voice | ElevenLabs API | Natural voice, bukan AI slop. Indonesian voices available |
| Platform | TikTok only | Focus > spread thin |
| AI Video Gen | **Kling AI** (via fal.ai) | $0.07/sec, image+text→video, best for e-commerce product shots |
| Stock Footage | Pixabay API (primary) + Pexels (backup) | FREE, HD, 100 req/min (Pixabay), 200 req/hr (Pexels) |
| Video approach | **Mixed: stock footage + AI-generated hero shots** | Avoids "AI slop" feel, product shots look premium |
| Pipelines | Faceless + Clipping + Batch | Semua use case covered |
| MCP Bridge | Client + Server | Consume external MCP tools + expose agents sebagai MCP tools |
| LLM | OpenAI compatible API | Base URL + API key di .env, works with any provider |
| Followers | 1K+ assumed | Skip warm-up phase, langsung TikTok Shop Affiliate |
| Volume | 100 video/bulan | Conservative start, scale after validation |
| GPU local | RTX 3050 4GB | Can't run local video gen (needs 7.7GB+ VRAM), use API for that |
| No sample products | Pure automated | No need to buy physical products, use product photos from TikTok Shop |

---

## Architecture

```
                    USER (CLI)
                        │
            ┌───────────▼───────────┐
            │  🎯 SUPERVISOR        │
            │  (Marketing Director) │
            └───────────┬───────────┘
                        │
     ┌──────────────────┼──────────────────┐
     │                  │                  │
     ▼                  ▼                  ▼
 🔍 RESEARCH      ✍️ STRATEGY        📊 ANALYTICS
 (Market Intel)   (Content Plan)     (Performance)
                      │
              ┌───────┴───────┐
              ▼               ▼
       📝 SCRIPT        🏷️ SEO
       WRITER           AGENT
              │
              ▼
        🎬 PRODUCER
        (Video Gen)
              │
              ▼
        📱 PUBLISHER
        (Upload/Pack)

    ┌──────────────────────────┐
    │      MCP BRIDGE          │
    │  Client ↔ Server         │
    │  (connect + expose)      │
    └──────────────────────────┘
```

---

## Agents Detail

### 1. 🎯 SUPERVISOR (Marketing Director)

**Role:** Orchestrator. Menerima command user, delegasi ke agents, QA, approve/reject.

**Input:** `ContentRequest` (user command text)
**Output:** `PublishPackage[]` (final approved content)

**Behavior:**
1. Parse user command → tentukan pipeline (faceless / clipping / batch)
2. Delegasi ke Research Agent → tunggu `ResearchBrief`
3. Delegasi ke Strategy Agent → tunggu `ContentStrategy`
4. Delegasi ke Script Writer → tunggu `ScriptPackage` (3 variasi)
5. Delegasi ke SEO Agent → tunggu `SEOPackage`
6. Delegasi ke Producer Agent → tunggu `VideoOutput[]`
7. QA check (video ada, durasi ok, subtitles ada)
8. Assemble `PublishPackage[]` → delegasi ke Publisher

**Error handling:**
- Kalau agent fail → retry 1x, kalau fail lagi → skip dan lanjut
- Kalau video generation fail → fallback ke simpler visual

---

### 2. 🔍 RESEARCH (Market Researcher)

**Role:** Cari produk trending, analisa kompetitor, identify market gaps.

**Input:** Niche/category + target audience
**Output:** `ResearchBrief`

**Data yang dicari:**
- Produk trending di TikTok Shop (via web search, TikTok Creative Center)
- Commission rate per produk
- Competitor content (video sejenis yang sudah ada)
- Trending keywords di niche
- Market gaps (produk bagus tapi konten jelek = peluang)

**Tools:**
- `web_search(query)` — search TikTok Shop, beauty blogs, etc
- `pixabay_video_search(query)` — cek visual content yang tersedia
- `pexels_video_search(query)` — backup video source
- `scrape_product_page(url)` — get product data from TikTok Shop / Shopee
- `remove_background(image_path)` — clean product image for Kling AI
- MCP tools (kalau ada Playwright → bisa browse TikTok langsung)

---

### 3. ✍️ STRATEGY (Content Strategist)

**Role:** Tentukan hook formula, angle cerita, posting schedule, audio.

**Input:** `ResearchBrief`
**Output:** `ContentStrategy`

**Hook Formulas (6 types):**
1. `bold_statement` — "Kebanyakan orang SALAH pakai sunscreen..."
2. `curiosity_gap` — "Rahasia kulit glowing yang nobody talks about..."
3. `social_proof` — "10.000+ orang sudah coba, ini hasilnya..."
4. `pattern_interrupt` — [visual/text yang unexpected, bikin berhenti scroll]
5. `negative_hook` — "JANGAN beli ini kalau..."
6. `before_after` — "Dulu kusam, sekarang glowing cuma pakai ini..."

**Output fields:**
- `hook_formula` — which of 6 to use
- `angle` — specific story angle
- `posting_time` — optimal time (default: 19:00-20:00 WIB for beauty)
- `audio_suggestion` — trending sound name
- `duration_seconds` — 15-30 detik

---

### 4. 📝 SCRIPT WRITER

**Role:** Tulis 3 variasi script berdasarkan strategy brief. Bahasa Indonesia natural.

**Input:** `ContentStrategy` + `ResearchBrief`
**Output:** `ScriptPackage` (3x `ScriptVariation`)

**Script structure (per variation):**
```
Segment 1 (0-3s):  HOOK — implementasi hook formula
Segment 2 (3-10s): PROBLEM — pain point audience
Segment 3 (10-20s): SOLUTION — produk sebagai jawaban
Segment 4 (20-25s): CTA — "klik keranjang kuning"
```

**Setiap segment punya:**
- `start_sec`, `end_sec` — timing
- `segment_role` — "hook" | "problem" | "agitation" | "solution" | "cta"
- `narration` — apa yang diucapkan voiceover
- `visual_type` — `stock_footage` | `ai_generated` | `info_overlay` | `product_screenshot` | `mixed`
- `visual_description` — human-readable visual description
- `stock_search_query` — Pixabay/Pexels query (for stock_footage segments)
- `kling_prompt` — Kling AI prompt (for ai_generated segments, from template library)
- `on_screen_text` — text overlay di video
- `sfx_type` — `dramatic_boom` | `whoosh` | `splash` | `ding` | `cash_register` | etc
- `text_style` — `big_center` | `subtitle` | `bullet_list` | `price_tag`

**3 variasi = A/B/C testing:**
- Variation A: hook berbeda atau angle berbeda
- Variation B: angle sama, delivery berbeda
- Variation C: completely different approach

---

### 5. 🏷️ SEO AGENT

**Role:** Optimize caption, hashtags, keywords, sound untuk TikTok algorithm.

**Input:** `ScriptPackage` + `ResearchBrief`
**Output:** `SEOPackage`

**Output fields:**
- `caption` — keyword-rich tapi natural, max 150 chars
- `hashtags` — 5 hashtags (2 trending + 3 niche-specific)
- `keywords` — untuk TikTok search SEO
- `sound_name` — trending sound recommendation
- `sound_url` — link ke sound (kalau ada)

**Hashtag strategy:**
- 2x trending (high volume, e.g. #fyp, #racuntiktok)
- 2x niche (medium volume, e.g. #sunscreenmurah, #skincareroutine)
- 1x specific (low volume, e.g. #spf50indonesia)

---

### 6. 🎬 PRODUCER

**Role:** Generate actual video file (MP4, 9:16, 1080x1920).

**Input:** `ScriptVariation` + `SEOPackage` + `ContentStrategy`
**Output:** `VideoOutput`

#### Video Composition Strategy: MIXED APPROACH

Setiap video terdiri dari 3 jenis visual source:

```
┌─────────────────────────────────────────────────────────┐
│ VISUAL SOURCE PER SCENE                                  │
│                                                          │
│ 1. STOCK FOOTAGE (Pixabay/Pexels)                       │
│    → "Human moments": cuci muka, apply skincare, dll    │
│    → FREE, HD quality, royalty-free                     │
│    → Download via API, FFmpeg resize ke 1080x1920       │
│                                                          │
│ 2. AI-GENERATED VIDEO (Kling AI via fal.ai)             │
│    → "Product hero shots": produk jatuh ke air,         │
│      cipratan, zoom in, cinematic product reveal         │
│    → Input: foto produk + text prompt                   │
│    → $0.07/detik (5 detik = $0.35 per shot)            │
│    → API call, async (10-30 sec generation time)        │
│                                                          │
│ 3. SCREENSHOTS / OVERLAYS (FFmpeg text draw)            │
│    → Product name, price, rating, review count          │
│    → Animated text, kinetic typography                   │
│    → Before-after comparison images                      │
│    → Generated locally via FFmpeg drawtext filter        │
└─────────────────────────────────────────────────────────┘
```

**Typical 25-second video composition:**
```
0-3s   → Stock footage (hook visual, e.g. cewek sedih liat cermin)
         + BIG TEXT OVERLAY (hook kalimat)
         + SFX: dramatic boom

3-10s  → Stock footage (problem visual, e.g. kulit kusam, matahari)
         + Text overlay (stats/data)
         + SFX: whoosh transitions

10-15s → AI-GENERATED (product hero shot via Kling)
         "Produk jatuh ke air berisi buah, cipratan dramatis,
          produk naik ke depan, cinematic lighting"
         + SFX: splash + notification ding

15-20s → Screenshot produk (nama, harga, rating, terjual)
         + Stock footage (cewek happy, kulit glowing)
         + Text overlay (benefits list)

20-25s → Product image + CTA text animation
         + SFX: notification sound
         + "Keranjang Kuning" text

Total: 2-3 stock clips + 1 AI-generated shot + 5-8 text overlays + 3-5 SFX
     = 15-20 visual elements dalam 25 detik (HIGH DENSITY = no boredom)
```

#### Mode A: Faceless Video Pipeline

```
1. Parse script segments → get visual_description per segment
2. CLASSIFY each segment's visual type:
   a. "human_moment" → Pixabay/Pexels stock footage
   b. "product_hero" → Kling AI image-to-video generation
   c. "info_overlay" → FFmpeg text/graphics overlay
3. For STOCK segments:
   a. Search Pixabay API: query based on visual_description
   b. Download HD video clip → FFmpeg resize/crop ke 1080x1920
4. For AI-GENERATED segments:
   a. Get product image (from TikTok Shop / seller page)
   b. Compose Kling AI prompt from visual_description
   c. Call fal.ai Kling API (image_url + prompt + duration=5)
   d. Poll for result → download generated video
   e. FFmpeg resize/crop ke 1080x1920
5. Generate voiceover dari full_narration via ElevenLabs TTS
6. Compose video (FFmpeg, LOCAL on RTX 3050):
   a. Concat all scene clips in order
   b. Add voiceover audio track
   c. Add animated subtitles (word-by-word highlight)
   d. Add background music (low volume)
   e. Add text overlays per segment (drawtext filter)
   f. Add SFX (whoosh, boom, splash, ding) at transitions
   g. Add transitions (crossfade, zoom punch)
7. Export MP4, 1080x1920, 30fps
```

#### Mode B: Clipping Pipeline

```
1. Download video dari YouTube URL (yt-dlp)
2. Transcribe audio (faster-whisper) → timestamped transcript
3. Analyze transcript → identify viral moments:
   - High emotion segments
   - Controversial statements
   - Funny/entertaining parts
   - Educational "aha" moments
4. Clip 3-5 segments (15-60 detik each)
5. For each clip:
   a. Reframe ke 9:16 (face tracking / center crop)
   b. Add animated captions
   c. Add hook text di awal
   d. Add CTA di akhir
6. Export clips
```

#### Kling AI Integration Detail

```python
# fal.ai Kling 2.5 Turbo Pro — Image to Video
import fal_client

result = fal_client.subscribe(
    "fal-ai/kling-video/v2.5-turbo/pro/image-to-video",
    arguments={
        "image_url": product_image_url,  # dari TikTok Shop
        "prompt": "The sunscreen bottle falls into clear water "
                  "filled with tropical fruits, water splashes "
                  "dramatically, product rises to front center, "
                  "cinematic studio lighting",
        "duration": 5  # 5 seconds
    }
)

video_url = result["video"]["url"]
# Download → FFmpeg resize to 1080x1920 → concat into final video
```

**Tools:**
- `pixabay_video_search(query, count)` → HD stock video clips
- `pexels_video_search(query, count)` → HD stock video clips (backup)
- `kling_generate(image_url, prompt, duration)` → AI product hero video
- `elevenlabs_tts(text, voice_id)` → audio file
- `whisper_transcribe(audio_path)` → timestamped text
- `ffmpeg_compose(segments, audio, subtitles, overlays, sfx)` → video file
- `yt_download(url)` → video file

---

### 7. 📱 PUBLISHER

**Role:** Export upload-ready package / auto-post via API.

**Input:** `VideoOutput` + `SEOPackage` + `ContentStrategy`
**Output:** `PublishPackage`

#### Mode Sekarang (Manual):
```
1. Save video ke output/videos/
2. Generate caption.txt (siap copy-paste)
3. Generate hashtags.txt
4. Generate schedule.json (recommended posting time)
5. Print summary ke terminal
```

#### Mode Nanti (Auto-post, setelah TikTok API ready):
```
1. Upload video via TikTok Content Posting API
2. Set caption + hashtags
3. Schedule posting di optimal time
4. Log status (published / failed)
5. Handle OAuth token refresh
```

---

### 8. 📊 ANALYTICS

**Role:** Track performance, analyze patterns, suggest improvements.

**Input:** Published content data (manual input atau scraped)
**Output:** `AnalyticsReport`

**Metrics tracked:**
- Views, likes, comments, shares per video
- Completion rate
- Best performing hook formula
- Best posting time
- Best performing script variation (A/B/C)

**Feedback loop:**
```
Analytics Report → Strategy Agent (improve hooks/timing)
                → Script Writer (improve CTAs)
                → Producer (improve visuals)
```

---

## MCP Bridge

### MCP Client (consume external MCP servers)

**Config di .env:**
```
MCP_SERVERS=playwright|stdio|npx @playwright/mcp@latest, filesystem|stdio|python -m mcp_server_filesystem ./data
```

**Flow:**
```
1. Parse MCP_SERVERS dari .env
2. Connect ke setiap server (stdio / SSE / streamable-http)
3. Discover available tools dari setiap server
4. Wrap setiap MCP tool sebagai LangGraph @tool
5. Agents bisa invoke MCP tools secara dynamic
```

**Use cases:**
- Playwright MCP → Research Agent bisa browse TikTok langsung
- Filesystem MCP → Producer Agent bisa read/write video files
- Custom MCP → connect ke database, API, dll

### MCP Server (expose agents as MCP tools)

**Exposed tools:**
```
research_product(query: str) → ResearchBrief
generate_strategy(brief: ResearchBrief) → ContentStrategy
write_script(strategy: ContentStrategy) → ScriptPackage
optimize_seo(script: ScriptPackage) → SEOPackage
create_video(script: ScriptVariation) → VideoOutput
publish_video(package: PublishPackage) → PublishPackage
run_full_pipeline(command: str) → list[PublishPackage]
```

**External AI (Claude, GPT, etc) bisa:**
```python
# Claude calls your agents via MCP
result = mcp.call_tool("research_product", {"query": "sunscreen SPF 50 Indonesia"})
result = mcp.call_tool("run_full_pipeline", {"command": "skincare acne cewek 18-25"})
```

---

## Image Search Pipeline

### HD Photo/Video Sources (semua free)

| Source | API Key | Rate Limit | Best For |
|---|---|---|---|
| **Pixabay** | Free (daftar) | 100 req/min | Stock video clips + audio/SFX + images |
| **Pexels** | Free (daftar) | 200 req/hour | Lifestyle, beauty, people video clips |

### Search Flow

```
Script segment: visual_description = "cewek cuci muka sedih"
    │
    ├─→ Pixabay video search: "woman washing face sad" → top 5 results
    ├─→ Pexels video search: "woman skincare routine sad" → top 5 results
    │
    ├─→ Filter: resolution >= 1080x1920 (atau bisa crop)
    ├─→ Filter: orientation portrait/vertical preferred
    ├─→ Filter: duration >= segment duration needed
    ├─→ Score: relevance + quality + uniqueness
    │
    └─→ Download best match → FFmpeg crop ke 9:16 → pass ke Producer
```

### AI Video Generation Flow (Kling AI)

```
Script segment: visual_type = "product_hero"
visual_description = "produk jatuh ke air berisi buah, cipratan dramatis"
    │
    ├─→ Get product image URL (dari TikTok Shop / seller page)
    │
    ├─→ Compose Kling prompt:
    │   "The {product_name} bottle falls gracefully into crystal clear water
    │    filled with {fruits}, dramatic water splash, product rises to
    │    front center, cinematic studio lighting, 4K quality"
    │
    ├─→ Call fal.ai API:
    │   fal-ai/kling-video/v2.5-turbo/pro/image-to-video
    │   image_url: product_image_url
    │   prompt: composed prompt
    │   duration: 5
    │
    ├─→ Poll for result (10-30 seconds)
    │
    └─→ Download generated video → FFmpeg crop ke 9:16 → pass ke Producer
```

### SFX Library (Pixabay Audio)

```
Pre-cached SFX library (download once, reuse):
  - whoosh_1.mp3, whoosh_2.mp3 (transitions)
  - boom_1.mp3 (dramatic hook)
  - splash_1.mp3 (water/product shots)
  - ding_1.mp3 (notifications, CTA)
  - cash_register.mp3 (CTA)
  - error_buzz.mp3 (problem segments)
  - magical_chime.mp3 (solution reveal)

Background music:
  - Download trending/upbeat tracks from Pixabay audio
  - Cache locally, reuse across videos
  - Lower volume to 15-20% under voiceover
```

---

## Video Output Example

### Faceless Video (Beauty Niche — Mixed Approach)

```
Product: Sunscreen SPF 50, Rp35.000
Hook: Negative Hook
Duration: 25 seconds

VISUAL SOURCES: 📹=Pixabay | 🤖=Kling AI | ✏️=FFmpeg text | 🔊=ElevenLabs

0-3s:   HOOK
        📹 Stock: cewek liat cermin, muka sedih (Pixabay: "woman sad mirror")
        ✏️ Text: "JANGAN pakai sunscreen ini kalau gamau dikira pakai filter ✨"
        🔊 Voice: "Jangan pakai sunscreen ini kalau kamu gamau dikira pakai filter"
        🔊 SFX: dramatic boom

3-8s:   PROBLEM
        📹 Stock: matahari terik, kulit kusam (Pixabay: "harsh sun skin")
        ✏️ Text: "90% cewek Indo salah pilih sunscreen"
        🔊 Voice: "Faktanya, 90% cewek Indonesia masih pakai sunscreen yang bikin kulit kusam"
        🔊 SFX: whoosh transition

8-10s:  AGITATION
        📹 Stock: cewek apply sunscreen lengket (Pixabay: "sticky cream face")
        ✏️ Text: "Lengket ❌ Berat ❌ Kusam ❌"
        🔊 Voice: "Yang bikin lengket, berat di muka, dan malah bikin kusam"
        🔊 SFX: error buzz

10-15s: SOLUTION — 🤖 KLING AI HERO SHOT
        🤖 Kling AI (input: foto produk + prompt):
           "Sunscreen bottle falls gracefully into crystal clear water
            filled with lemons and tropical fruits, dramatic water
            splash, product rises to front center, cinematic lighting"
        ✏️ Text: (none — let the visual speak)
        🔊 Voice: "Nah ini dia..."
        🔊 SFX: splash + magical chime

15-20s: PRODUCT DETAILS
        ✏️ Screenshot: produk di TikTok Shop (nama, Rp35.000, ⭐4.8, 10rb+ terjual)
        📹 Stock: cewek apply sunscreen ringan, kulit glowing (Pixabay: "glowing skin apply")
        ✏️ Text: "SPF 50 PA++++ | Ringan | Cuma Rp35rb"
        🔊 Voice: "SPF 50 PA++++, teksturnya ringan banget, ga lengket. Cuma 35 ribu"
        🔊 SFX: notification ding

20-25s: CTA
        ✏️ Product image + animated "Keranjang Kuning" text
        📹 Stock: cewek senyum happy (Pixabay: "happy woman smile beauty")
        ✏️ Text: "Klik keranjang kuning sebelum kehabisan! 🛒"
        🔊 Voice: "Buruan klik keranjang kuning sebelum kehabisan ya"
        🔊 SFX: cash register ding

SUMMARY PER VIDEO:
  📹 Stock clips: 4 (Pixabay, FREE)
  🤖 AI-generated: 1 (Kling, $0.35)
  ✏️ Text overlays: 6 (FFmpeg, FREE)
  🔊 SFX: 5 (Pixabay audio, FREE)
  🔊 Voiceover: 1 (ElevenLabs, ~$0.10)
  = TOTAL: $0.45
```

---

## Tech Stack

| Layer | Tech | Cost | Local/API |
|---|---|---|---|
| AI Core | LangGraph + LangChain | FREE | Local |
| LLM | OpenAI Compatible API | User's API key | API |
| AI Video Gen | **Kling 2.5 Turbo Pro** (fal.ai) | **$0.35/5-sec shot** | API |
| Voice | ElevenLabs API | ~$5/bulan (starter plan) | API |
| Stock Footage | **Pixabay API** + Pexels API | FREE | API |
| Video Editing | FFmpeg (local) | FREE | Local RTX 3050 |
| Transcription | faster-whisper (local) | FREE | Local RTX 3050 |
| Download | yt-dlp | FREE | Local |
| AI Images | Stable Diffusion 1.5 (local, optional) | FREE | Local RTX 3050 |
| MCP | mcp Python SDK | FREE | Local |
| HTTP | httpx + BeautifulSoup | FREE | Local |
| CLI | Typer + Rich | FREE | Local |
| Config | Pydantic + dotenv | FREE | Local |

---

## RTX 3050 4GB — What Runs Where

| Task | Runs On? | Why |
|---|---|---|
| FFmpeg (video compose, concat, text overlay, SFX) | ✅ Local | CPU/GPU-light, no VRAM issue |
| Audio TTS (ElevenLabs download) | ✅ Local | Minimal resources |
| Image generation (SD 1.5, low-res) | ✅ Local | 4GB enough for SD 1.5 with --lowvram |
| Image processing (crop, resize, composite) | ✅ Local | PIL/OpenCV, minimal VRAM |
| faster-whisper (transcription) | ✅ Local | small model fits in 4GB |
| yt-dlp (download) | ✅ Local | No GPU needed |
| **AI Video Generation (image-to-video)** | ❌ API only | Min 7.7GB VRAM needed, 4GB not enough |
| **High-res AI image (SDXL)** | ❌ API only | 8GB+ VRAM needed |

---

## Monthly Budget (100 videos/bulan)

| Item | Per Unit | Monthly (100 vid) |
|---|---|---|
| Kling AI (1 hero shot/video, 5 sec) | $0.35 | **$35.00** |
| ElevenLabs voiceover (~25 sec/video) | ~$0.10 | **$10.00** |
| LLM API (script generation, SEO) | ~$0.05 | **$5.00** |
| Pixabay stock footage | FREE | **$0.00** |
| Pexels stock footage | FREE | **$0.00** |
| FFmpeg (local) | FREE | **$0.00** |
| Pixabay audio (SFX + music) | FREE | **$0.00** |
| **TOTAL** | ~$0.50/video | **~$50/bulan (Rp800.000)** |

### Break-even Analysis
```
Monthly cost: $50 (Rp800.000)
Avg commission per sale: Rp15.000 ($0.94)
Break-even: 54 sales/month from 100 videos

If conversion rate = 3% (TikTok Shop avg):
  → Need 1,800 clicks/month
  → Need 18 clicks/video (very achievable with good hooks)
  → At 5% CTR from views: need 36,000 total views/month
  → 360 views/video average (very achievable)
```

---

## Product Data Acquisition

How do we get product info (name, price, image, commission) without TikTok Shop API?

### Source Priority:
```
1. TikTok Shop product page (scrape via Playwright MCP / httpx)
   → product name, price, rating, sold count, images
   → commission rate (visible on affiliate dashboard)

2. Shopee / Tokopedia product page (backup, scrape)
   → same data fields, different URL structure

3. Manual input (user provides product URL or name)
   → Research Agent enriches with web search

4. TikTok Creative Center (trends data)
   → trending products, hashtags, sounds
   → URL: ads.tiktok.com/business/creativecenter
```

### Product Image Acquisition:
```
For Kling AI hero shots, we need a CLEAN product image:

1. Download from TikTok Shop product listing (main image)
2. Remove background (transparent PNG):
   - Use rembg (Python library, FREE, runs on CPU/RTX 3050)
   - OR use remove.bg API (free tier: 50/month)
3. Save transparent PNG → pass to Kling AI as image_url
```

### Affiliate Link:
```
Phase 1 (Manual):
  → TikTok Shop Affiliate Showcase page
  → User manually copies affiliate link from dashboard
  → System includes link in publish package

Phase 2 (Semi-auto):
  → Scrape affiliate link from TikTok Shop Affiliate Center
  → Requires logged-in session (Playwright MCP)
```

---

## Kling AI Prompt Template Library

Pre-built prompt templates per product category for consistent quality:

### Skincare (Sunscreen, Moisturizer, Serum)
```python
SKINCARE_HERO = (
    "The {product_name} bottle slowly falls into crystal clear water "
    "filled with {fruits_ingredients}, dramatic water splash in slow motion, "
    "the product rises to front center, water droplets glisten under "
    "cinematic studio lighting, luxury beauty advertisement style, 4K"
)

SKINCARE_TEXTURE = (
    "Close-up of creamy white {product_type} being squeezed from the "
    "{product_name} tube onto fingertips, the cream spreads smoothly "
    "showing its lightweight texture, soft natural lighting, "
    "beauty macro photography style, vertical composition"
)
```

### Makeup (Foundation, Lipstick, Eyeshadow)
```python
MAKEUP_REVEAL = (
    "The {product_name} lipstick case opens elegantly, the lipstick "
    "twists up revealing its rich {color} color, the product slowly "
    "rotates showing the luxurious packaging, dramatic studio "
    "lighting with warm golden tones, beauty commercial style, 4K"
)
```

### Haircare (Shampoo, Hair Oil, Hair Mask)
```python
HAIRCARE_FLOW = (
    "The {product_name} bottle tips over and silky {color} liquid "
    "pours out in slow motion, the liquid creates beautiful flowing "
    "patterns, botanical ingredients ({ingredients}) float around it, "
    "cinematic lighting, luxury haircare advertisement, 4K"
)
```

### Body Care (Body Lotion, Body Scrub, Body Wash)
```python
BODYCARE_SPLASH = (
    "The {product_name} container bursts open with {fruit} splashing "
    "around it, creamy lotion texture visible, fresh and clean "
    "aesthetic, bright studio lighting with tropical vibes, "
    "beauty product commercial style, vertical 9:16, 4K"
)
```

### Prompt Engineering Rules:
- Always specify "vertical composition" or "9:16 aspect ratio"
- Always specify "cinematic" or "commercial style" for quality
- Include specific ingredients/fruits that match the product
- Use "slow motion" for premium feel
- Never use brand names in prompt (Kling may refuse)

---

## Content Deduplication & Product Tracking

### Problem:
100 videos/bulan × 4 stock clips each = 400 stock clips used.
Pixabay beauty niche has limited variety → high risk of reusing same footage.
TikTok may flag repetitive content as "low quality" or "spam".

### Solution: DeduplicationTracker

```python
class DeduplicationTracker:
    used_stock_urls: list[str]     # never download same clip twice
    used_product_ids: list[str]    # don't feature same product too often
    used_kling_prompts: list[str]  # vary AI-generated shots
    stock_usage_count: dict[str, int]  # track per-URL usage

    def is_fresh(self, url: str) -> bool:
        return url not in self.used_stock_urls

    def product_cooldown(self, product_id: str) -> bool:
        """Don't feature same product more than once per 7 days."""
        ...
```

### Persistence:
```
output/
  dedup_state.json     # saved between runs
  {
    "used_stock_urls": [...],
    "used_products": [...],
    "last_used_dates": {...}
  }
```

### Stock Footage Variety Strategy:
```
Per video, use DIFFERENT search queries for each scene:
  Scene 1: "woman sad mirror bathroom"     → different clip
  Scene 3: "happy woman smile skincare"    → different clip

Never use the same Pixabay video ID twice in the same month.
Rotate between Pixabay and Pexels as primary source per video.
```

---

## Font Management

### FFmpeg drawtext requires .ttf font files.

Indonesian characters (é, ñ, etc) need fonts with good Unicode support.

**Recommended fonts (FREE):**
| Font | Style | Best For |
|---|---|---|
| Noto Sans | Clean, universal | Body text, subtitles |
| Poppins | Modern, rounded | Hook text, headlines |
| Inter | Professional | Price tags, stats |
| Montserrat Bold | Impactful | Big hook text |

**Setup:**
```
1. Download from Google Fonts (free, OFL license)
2. Save to fonts/ directory in project
3. Set SUBTITLE_FONT_PATH in .env
4. If empty → FFmpeg uses default (may not render Indonesian well)
```

**FFmpeg drawtext with custom font:**
```bash
ffmpeg -i input.mp4 -vf \
  "drawtext=fontfile=fonts/Poppins-Bold.ttf:text='JANGAN PAKAI INI':\
   fontsize=64:fontcolor=white:borderw=3:bordercolor=black:\
   x=(w-text_w)/2:y=h*0.3:enable='between(t,0,3)'" \
  output.mp4
```

---

## ElevenLabs Word-Level Timestamps

### Problem:
For word-by-word subtitle highlighting ("karaoke style"), we need the exact timing of each word in the voiceover.

### Solution:
ElevenLabs API supports `output_format="pcm_24000"` or we use their timestamped output.

```python
from elevenlabs import generate

# ElevenLabs returns word-level timestamps
audio, timestamps = generate_with_timestamps(
    text=narration_text,
    voice_id=voice_id,
    model="eleven_multilingual_v2"
)

# timestamps = [
#   {"word": "Jangan", "start": 0.0, "end": 0.35},
#   {"word": "pakai", "start": 0.35, "end": 0.65},
#   {"word": "sunscreen", "start": 0.65, "end": 1.10},
#   ...
# ]

# → Pass to FFmpeg for word-by-word subtitle animation
# → Highlight current word in yellow, rest in white
```

### Alternative (if ElevenLabs timestamps not available):
```python
# Use faster-whisper to transcribe the generated audio locally
# faster-whisper provides word-level timestamps with model "small"
from faster_whisper import WhisperModel
model = WhisperModel("small", device="cuda")
segments, info = model.transcribe("voiceover.mp3", word_timestamps=True)
for seg in segments:
    for word in seg.words:
        print(f"{word.word}: {word.start:.2f}-{word.end:.2f}")
```

---

## Stock Footage Orientation Strategy

### Problem:
Most Pixabay/Pexels footage is LANDSCAPE (16:9). Cropping to 9:16 loses 60%+ content and looks bad.

### Solutions (in priority order):

```
1. SEARCH FILTER: orientation=portrait (vertical)
   Pixabay: &orientation=vertical
   Pexels: &orientation=portrait
   → Not all queries have vertical results, but try first

2. CROP SMART: Center-crop with face detection
   → Use FFmpeg crop filter centered on detected face/subject
   → Better than naive center crop

3. LETTERBOX: Add blurred background
   → Keep original landscape video
   → Add blurred + scaled version as background
   → Main video centered with black/blurred bars top/bottom
   → Looks intentional, not broken

4. PAN & SCAN: Slow zoom + pan
   → Start zoomed out, slowly zoom into point of interest
   → Simulates camera movement, looks cinematic
   → FFmpeg: zoompan filter

5. MIX: Combine landscape stock with portrait overlays
   → Stock footage as BACKGROUND (blurred, scaled to 9:16)
   → Text overlays + product image as FOREGROUND (sharp)
   → Viewer focuses on text/product, not background quality
```

### Recommended approach for beauty niche:
```
Primary: Option 1 (search vertical) + Option 5 (text-heavy overlay)
Fallback: Option 4 (pan & scan) if no vertical footage found
```

---

## Kling AI Retry & Fallback Strategy

### Retry Logic:
```
1. Generate video → download → check basic quality:
   - File exists and > 100KB
   - Duration matches requested duration
   - Resolution is at least 720p

2. If quality check FAILS:
   - Retry with same prompt (up to max_retries from config, default 2)
   - Log failure reason

3. If ALL retries fail:
   - FALLBACK: Use product image as static frame
   - Add FFmpeg zoom animation (slow zoom in on product)
   - Add particle/sparkle overlay effect
   - Still looks good, just not AI-animated
```

### Fallback Visual (no Kling):
```bash
# Static product image with zoom + sparkle overlay
ffmpeg -loop 1 -i product.png -i sparkle_overlay.mp4 \
  -filter_complex "
    [0:v]zoompan=z='min(zoom+0.001,1.5)':d=150:s=1080x1920[zoomed];
    [zoomed][1:v]overlay=0:0:shortest=1
  " -t 5 -c:v libx264 fallback_hero.mp4
```

### Cost Control:
```
Per video: max 2 Kling generations (1 primary + 1 retry)
Monthly cap: 200 Kling generations max (100 videos × 2)
= $70/month max on Kling (within $50 budget with margin)

Track in CostTracker:
  kling_cost_usd += 0.35 per successful generation
  if monthly_total > monthly_budget * 0.8: warn user
```

---

## Cost Tracking Mechanism

### Per-Run Tracking:
```python
class CostTracker:
    kling_cost_usd: float = 0.0
    elevenlabs_cost_usd: float = 0.0
    llm_cost_usd: float = 0.0
    videos_generated: int = 0

    @property
    def total(self) -> float:
        return self.kling_cost_usd + self.elevenlabs_cost_usd + self.llm_cost_usd
```

### Persistence:
```
output/cost_log.jsonl   # append-only, one line per run
{"date": "2025-01-15", "kling": 0.35, "elevenlabs": 0.10, "llm": 0.05, "total": 0.50, "videos": 1}
{"date": "2025-01-15", "kling": 0.70, "elevenlabs": 0.20, "llm": 0.10, "total": 1.00, "videos": 2}
```

### Monthly Summary:
```
python main.py costs --month 2025-01
→ Total spent: $45.50 / $50.00 budget (91%)
→ Videos generated: 91
→ Average cost per video: $0.50
→ Kling AI: $31.85 (70%)
→ ElevenLabs: $9.10 (20%)
→ LLM API: $4.55 (10%)
→ ⚠️ Approaching budget limit!
```

---

## TikTok Content Compliance (Beauty Niche)

### What's ALLOWED:
- ✅ Product reviews (honest opinions)
- ✅ Before/after (with real results, not exaggerated)
- ✅ Ingredient highlights
- ✅ Price comparisons
- ✅ "Racun TikTok" style recommendations

### What's RESTRICTED / RISKY:
- ❌ Health claims ("cures acne in 3 days") → TikTok violation
- ❌ Exaggerated before/after (obviously fake) → flagged
- ❌ "Dermatologist recommended" (without proof) → misleading
- ❌ Comparing specific competitor brands negatively → brand complaints
- ❌ Using copyrighted music without TikTok license → muted
- ❌ Reposting other creator's content without transformation → DMCA

### System Safeguards:
```
Script Writer prompt includes:
  "DO NOT make health claims or promises of specific results.
   DO NOT use phrases like 'dijamin', 'pasti', '100% efektif'.
   DO NOT mention competitor brands by name negatively.
   Use phrases like 'menurut review', 'banyak yang bilang', 'cocok untuk'."

Supervisor QA check:
  - Scan script for banned phrases → reject if found
  - Check for health claims → flag for manual review
```

---

## Affiliate Link Strategy

### How viewers find the product:

```
Phase 1 (Manual Upload):
  → Video posted manually to TikTok
  → Product link in TikTok bio (Linktree/Bio.link)
  → Caption: "Link di bio ya! 🛒"
  → CTA in video: "Klik link di bio"

Phase 2 (TikTok Shop Showcase):
  → Apply for TikTok Shop Showcase (requires 1K followers)
  → Products appear as "shop" tab on profile
  → CTA in video: "Klik keranjang kuning" (yellow basket icon)
  → Direct in-app purchase = higher conversion

Phase 3 (Auto-post + Showcase):
  → TikTok Content Posting API uploads video
  → Product tagged via TikTok Shop API
  → Yellow basket appears automatically
  → Highest conversion (zero friction)
```

---

## Clipping Pipeline — Copyright Warning

```
⚠️  CLIPPING from YouTube carries copyright risk:

Risk Level: MEDIUM-HIGH
  - Original creator can DMCA takedown your TikTok
  - TikTok may ban account for repeated IP violations
  - Indonesian copyright law (UU No. 28/2014) protects creators

Mitigation (NOT legal protection, just reduces detection):
  1. Transform significantly (add voiceover, text, new context)
  2. Use short clips only (5-15 seconds, not full video)
  3. Credit original creator in caption
  4. Avoid clips from major brands / celebrities (they have legal teams)
  5. Prefer clips from smaller creators who are less likely to DMCA

RECOMMENDATION:
  Focus on FACELESS pipeline first (zero copyright risk).
  Only use clipping pipeline with content you have permission for.
  System should log a warning when clipping pipeline is used.
```

---

## Build Order

### Phase 1: Foundation
1. `config/settings.py` — Pydantic settings from .env ✅ Done
2. `utils/llm.py` — ChatOpenAI wrapper ✅ Done
3. `models/schemas.py` — all data models ✅ Done

### Phase 2: MCP Bridge
4. `mcp_bridge/client.py` — connect to external MCP servers
5. `mcp_bridge/server.py` — expose agents as MCP tools
6. `mcp_bridge/tool_adapter.py` — MCP ↔ LangGraph adapter
7. `mcp_bridge/discovery.py` — auto-discover tools

### Phase 3: Tools
8. `tools/image_search.py` — Pixabay + Pexels HD video/image search & download
9. `tools/kling_video.py` — **Kling AI image-to-video generation (fal.ai)** + retry/fallback
10. `tools/elevenlabs_tts.py` — ElevenLabs voiceover generation + word timestamps
11. `tools/ffmpeg_tools.py` — video compose, subtitle overlay, SFX, transitions, export
12. `tools/background_removal.py` — product image background removal (rembg)
13. `tools/whisper_tools.py` — audio transcription (for clipping pipeline)
14. `tools/yt_downloader.py` — YouTube video download
15. `tools/web_search.py` — general web search + TikTok Shop scraping
16. `tools/hook_formulas.py` — 6 viral hook templates
17. `tools/cost_tracker.py` — API cost logging + budget warnings
18. `tools/dedup_tracker.py` — stock footage + product deduplication
19. `tools/tiktok_tools.py` — TikTok API (future, placeholder now)

### Phase 4: Agents
20. `config/prompts/*.py` — system prompts for each agent
21. `agents/researcher.py`
22. `agents/strategist.py`
23. `agents/scriptwriter.py`
24. `agents/seo_agent.py`
25. `agents/producer.py`
26. `agents/publisher.py`
27. `agents/analytics.py`
28. `agents/supervisor.py` — supervisor node

### Phase 5: Workflows
29. `workflows/content_pipeline.py` — full pipeline graph
30. `workflows/faceless_pipeline.py`
31. `workflows/clipping_pipeline.py`
32. `workflows/batch_pipeline.py`

### Phase 6: Entry Point
33. `main.py` — CLI (typer)
34. `README.md`

---

## File Structure

```
tiktok-viral-factory/
├── .env
├── .env.example
├── requirements.txt
├── README.md
├── main.py
│
├── config/
│   ├── settings.py
│   └── prompts/
│       ├── supervisor.py
│       ├── researcher.py
│       ├── strategist.py
│       ├── scriptwriter.py
│       ├── seo_agent.py
│       ├── producer.py
│       ├── analytics.py
│       └── publisher.py
│
├── agents/
│   ├── supervisor.py
│   ├── researcher.py
│   ├── strategist.py
│   ├── scriptwriter.py
│   ├── seo_agent.py
│   ├── producer.py
│   ├── analytics.py
│   └── publisher.py
│
├── tools/
│   ├── image_search.py
│   ├── kling_video.py
│   ├── elevenlabs_tts.py
│   ├── ffmpeg_tools.py
│   ├── background_removal.py
│   ├── whisper_tools.py
│   ├── yt_downloader.py
│   ├── web_search.py
│   ├── tiktok_tools.py
│   ├── hook_formulas.py
│   ├── cost_tracker.py
│   └── dedup_tracker.py
│
├── mcp_bridge/
│   ├── client.py
│   ├── server.py
│   ├── tool_adapter.py
│   └── discovery.py
│
├── workflows/
│   ├── content_pipeline.py
│   ├── faceless_pipeline.py
│   ├── clipping_pipeline.py
│   └── batch_pipeline.py
│
├── models/
│   └── schemas.py
│
├── utils/
│   ├── llm.py
│   └── file_handler.py
│
├── fonts/
│   └── (Poppins-Bold.ttf, NotoSans-Regular.ttf, etc.)
│
├── sfx/
│   └── (whoosh.mp3, boom.mp3, splash.mp3, ding.mp3, etc.)
│
└── output/
    ├── videos/
    ├── scripts/
    ├── reports/
    ├── cost_log.jsonl
    └── dedup_state.json
```

---

## Usage (Target)

```bash
# Setup
cp .env.example .env
# edit .env: fill OPENAI_BASE_URL, OPENAI_API_KEY, FAL_KEY, ELEVENLABS_API_KEY
pip install -r requirements.txt

# Single faceless video
python main.py create --product "sunscreen SPF 50" --target "cewek 18-25"

# Clip from YouTube (⚠️ copyright warning will be shown)
python main.py clip --url "https://youtube.com/watch?v=..." --count 5

# Batch generate
python main.py batch --niche "skincare" --count 10

# Interactive chat
python main.py chat

# Check costs
python main.py costs --month 2025-01

# Start MCP server
python main.py mcp-serve --port 3001
```
