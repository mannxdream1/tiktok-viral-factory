# MmannXdream website kit

Everything you need to build the MmannXdream website on any builder (Wix, Framer, Webflow, WordPress, Carrd, Hostinger...).

## Option A: use the app itself as the website (free link)
The `web/` folder is a ready website (it also installs as an app). Host it for free:

| Host | Command (run in `mmannxdream-app`) | Link you get |
|---|---|---|
| GitHub Pages | `npx gh-pages -d web` then turn Pages on in the repo settings (branch `gh-pages`) | `https://mannxdream1.github.io/<repo>/` |
| Netlify | `npx netlify-cli deploy --dir=web --prod` | `https://<name>.netlify.app` |
| Cloudflare Pages | `npx wrangler pages deploy web` | `https://<name>.pages.dev` |
| Vercel | `npx vercel web --prod` | `https://<name>.vercel.app` |

Each one asks you to log in the first time. You can connect your own domain later in that host's settings.

## Option B: build a marketing site on any builder
Copy the text from `site.json`:
1. **Hero:** `brand`, `tagline`, two buttons from `call_to_action`.
2. **Features:** 8 cards from `features`.
3. **How it works:** 4 steps from `how_it_works`.
4. **Download:** links to the APK, Mac zips and the web app (Option A link).
5. **FAQ:** from `faq`.
6. **Theme:** `colors` and `fonts`; SEO title/description from `seo`.

Screenshots: take them from the app (workspace, music, downloads, upscaler). Don't use Solo Leveling art on the website: it is copyrighted.
