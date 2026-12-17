# Yearzine

Turn a year of camera-roll photos into an art-directed, print-ready digital magazine and high-resolution 300-DPI full-bleed PDF, powered by **Gemini 4** and deployed on **Google Cloud Run**.

Built for **JustBuildLah with Gemini 4 for Everyone** (Technical Developers track, 5 Dec 2026).

## Gemini 4 Multi-Agent Pipeline

Yearzine orchestrates four specialized editorial agents using structured `responseJsonSchema` outputs (`src/lib/gemini.ts`):

1. **Photo Editor (`gemini-4-hydrogen` / Flash tier)** — Runs a deterministic pre-pass (`O(N * 35)` windowed + 16-bit `dHash` prefix clustering) to cut screenshots, blur, dark frames, and multi-angle museum/burst near-twins, then sends month-stratified thumbnail batches in parallel for pixel-grounded curation.
2. **Story Editor (`gemini-4-neon` / `gemini-4-carbon` Pro tier)** — Sequences unique, non-repeating frames across `3..24` spreads (`6..48` pages) using calendar, time-of-day, and location grounding.
3. **Art Director (`gemini-4-neon` / `gemini-4-carbon` Pro tier)** — Combines a private 64-character creative seed with issue pacing (`Loud | Editorial | Quiet`) to assign paper stocks, Risograph duotone washes, and a 5-part `DirectionContract`.
4. **Fresh-Context Design Critic (`gemini-4-neon` / `gemini-4-carbon` Pro tier)** — Captures a real Playwright PNG of a target spread, audits typography and margin balance strictly from the rendered image, applies a concrete fix when needed, and records before/after visual proof.

## Key Engineering Features

- **1,000-photo fast ingest & clustering**: Single-decode `512px` JPEG thumbnails + `dHash` (`CONCURRENCY = 12`) paired with windowed `O(N * 35)` + `dHash.slice(0, 4)` prefix-bucket clustering (`< 50ms` on 1,000 photos).
- **Google Photos Picker streaming**: Direct OAuth Picker import up to 1,000 photos with chunked 25-item ingest, adaptive CDN sizing, jittered backoff retries, and NDJSON heartbeat keepalives.
- **Subtle 50% Kodak Portra 400 grade**: EXIF/Picker-detected Apple iPhone frames receive a 50% `#yz-film-portra50` SVG analog color grade (toggleable `On | Off` in the Studio bar, isolated from duotone plates).
- **`.env`-only configuration**: All API keys and defaults (`GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, `PRINT_TRIM_SIZE=a5`) live strictly in server `.env` with `mtimeMs`-cached live reload — never in browser inputs or `localStorage`.
- **300-DPI full-bleed A5 PDF export**: Headless Chromium renders sequential full-bleed `154mm x 216mm` (`A5 + 3mm` bleed, or `A4` / `US Mag`) sheets directly to `yearzine-2026-a5.pdf`.

## Quickstart

```sh
npm install
cp .env.example .env   # add GEMINI_API_KEY (and optional GOOGLE_CLIENT_ID)
npm run dev            # http://localhost:3000 (health check: /api/health)
```

Verify before deploying:

```sh
npm run typecheck      # tsc --noEmit
npm run lint           # eslint .
npm run build          # production standalone build
```

## Public sample demo

The [public Yearzine demo](https://yearzine-demo.web.app) uses the bundled sample
archive and the local editorial planner. Visitors can browse the sample issue,
jump to a spread from the flat plan, and edit text in their tab.

```sh
npm ci
npm run build:demo
python3 -m http.server 4173 --directory out
```

The `out/` directory contains the complete static site. To release it to the
dedicated Firebase Hosting site, authenticate with a project owner account and run:

```sh
firebase deploy --only hosting --project gdp-event-xpoqti --config firebase.demo.json
```

## Deploy to Cloud Run

Use the automated deploy script (reads `.env` safely via a temporary `chmod 600` YAML file without echoing secrets):

```sh
chmod +x scripts/deploy-cloudrun.sh
./scripts/deploy-cloudrun.sh
```

Or build and run the container locally:

```sh
docker build -t yearzine .
docker run --rm -p 8080:8080 --env-file .env yearzine
```

## License

Licensed under the [GNU Affero General Public License v3.0](LICENSE).
