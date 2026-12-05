# Yearzine

Turn a year of camera-roll photos into an art-directed, print-ready digital magazine and high-resolution 300-DPI full-bleed PDF, powered by **Gemini 4** and deployed on **Google Cloud Run**.

Built for **JustBuildLah with Gemini 4 for Everyone** (Technical Developers track, 5 Dec 2026).

## Tech stack

- **Next.js (App Router) + React + TypeScript** — app shell and API routes, built with `output: "standalone"` for Cloud Run
- **`@google/genai`** — Gemini 4: a fast tier (`GEMINI_FLASH_MODEL`, photo triage) and a flagship tier (`GEMINI_PRO_MODEL`, editorial, art direction, critic passes)
- **`exifr`** — EXIF date / GPS / orientation / dimension extraction
- **`zod`** — strict runtime schemas for every pipeline contract (`src/lib/schema.ts`)
- **`playwright`** — headless Chromium rendering of full-bleed spreads to 300-DPI print PDFs (`src/lib/pdf.ts`)

## Quickstart

```sh
npm install
cp .env.example .env   # add your GEMINI_API_KEY
npm run dev            # http://localhost:3000 (health check: /api/health)
```

Verify before committing:

```sh
npm run typecheck      # tsc --noEmit
npm run lint           # eslint .
npm run build          # production standalone build
```

## Deploy to Cloud Run

The multi-stage `Dockerfile` produces a standalone Node server with Chromium
and system fonts, listening on `PORT=8080`:

```sh
gcloud run deploy yearzine \
  --source . \
  --region asia-southeast1 \
  --allow-unauthenticated \
  --set-env-vars GEMINI_API_KEY="$GEMINI_API_KEY"
```

Or build and run the image locally:

```sh
docker build -t yearzine .
docker run --rm -p 8080:8080 --env-file .env yearzine
```

## License

Licensed under the [GNU Affero General Public License v3.0](LICENSE).
