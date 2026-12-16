# Google Page 1 Organic Results Extractor

A **Node.js + TypeScript** web application that accepts a keyword phrase via an HTML page with a single `<input>` field, retrieves **organic search results from Google Page 1** without CAPTCHA blocks, and lets the user download them in a structured **JSON** (default) or **CSV** format.

## Supported Search Providers (CAPTCHA-free)

The application uses a multi-provider architecture (`GoogleSearchProvider`) configured via `.env`:
1. **Serper.dev** (`SERPER_API_KEY`) — recommended: 2,500 free queries with no credit card required, fast responses, real Google organic results. (using for now)
2. **SerpAPI** (`SERPAPI_API_KEY`) — supports both `SERPAPI_MODE=json` and `SERPAPI_MODE=html` (HTML mode parses raw Google SERP HTML through `parseGoogleSerpHtml`).
3. **Google Custom Search JSON API** (`GOOGLE_CSE_API_KEY` + `GOOGLE_CSE_CX`) — official Google API (100 free queries/day).

If `SEARCH_PROVIDER` is not set, the application automatically selects the first configured provider. An in-memory TTL cache (`CACHE_TTL_MS`, default 5 minutes) reduces duplicate upstream requests.

## Quick Start (Local)

```bash
# Set e.g. SERPER_API_KEY in .env
npm install
npm run dev
```

The app will be available at `http://localhost:3000`.

## Run with Docker Compose (Local Development)

```bash
docker compose up --build
```

Uses the lightweight `node:24-alpine` `dev` stage (`npm run dev` with live-reload) on `http://localhost:3000`.

## Deploy to Render.com (Free Tier)

1. Push this repository to GitHub (without `.env`).
2. In [Render](https://render.com), choose **New + -> Blueprint** (or **Web Service**) and connect the repository.
3. Render automatically reads `render.yaml` (`npm ci --include=dev && npm run build` -> `npm start`, health check `/health`).
4. Set your API key (e.g. `SERPER_API_KEY`) in the service **Environment** settings.
5. Once deployed, test `https://<your-service>.onrender.com`. *(Note: Free Render services spin down after 15 minutes of inactivity and take ~30–50s on the first wake-up request.)*

## Run Unit Tests and Build

```bash
npm test
npm run build
```

The Vitest suite covers:
- `tests/providers.test.ts` — `SerperProvider`, `SerpApiProvider` (JSON and HTML modes), `GoogleCseProvider`, `createSearchProviderFromEnv`, timeout handling, and `CachedSearchProvider`.
- `tests/googleSerpParser.test.ts` — extracting strictly organic results from Google HTML while excluding ads (`#tads`, `[data-text-ad]`), People Also Ask blocks, carousels, duplicate URLs, internal Google links (`/search?`), and detecting CAPTCHA / `enablejs`.
- `tests/exportFormatter.test.ts` — JSON schema output, RFC 4180 CSV escaping with UTF-8 BOM, and sanitized download filenames.
- `tests/app.test.ts` — input validation, `/health`, `/api/search`, `/api/export` download headers and payload normalization, and error status mapping (`400`, `429`, `503`).
- `tests/frontend.test.ts` — verifies that `public/index.html` contains exactly one `<input>` element.

## Project Structure
- `public/index.html`, `public/styles.css`, `public/app.js` — single-`<input>` UI with JSON and CSV download buttons.
- `src/providers/` — `SerperProvider`, `SerpApiProvider`, `GoogleCseProvider`, `CachedSearchProvider`, and `createSearchProviderFromEnv`.
- `src/parser/googleSerpParser.ts` — pure Cheerio parser extracting strictly organic search results from Google HTML.
- `src/formatter/exportFormatter.ts` — JSON and CSV serializers.
- `src/app.ts` & `src/server.ts` — Express server and REST API (`GET /api/search`, `POST /api/export`, `GET /health`).
