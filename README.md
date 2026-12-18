# FetchLab — REST API Client in Your Browser

Test any REST API without leaving your browser. Build a request, hit **Send**, and read the
response — status code in plain English, timing, size, headers and a syntax-highlighted JSON
view. No sign-up, no backend, nothing uploaded.

## Live demo

👉 **https://fetchlab-dilawars-projects-825d5766.vercel.app/**

## What it does

- **Request builder** — all 7 common HTTP methods (GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS)
- **Query params** — key/value rows that build the final URL for you, with a live preview
- **Headers editor** — add/remove/enable/disable rows, plus one-click common headers
- **JSON & raw bodies** — with live JSON validation and a one-click formatter
- **Auth** — Bearer token or Basic auth (sent only to the URL you entered, never stored)
- **Response viewer** — status badge with a plain-English explanation, response time, size,
  Pretty (syntax-highlighted JSON) / Raw / Headers tabs, Copy + Download
- **cURL generator** — every request is also shown as a copy-paste cURL command
- **6 one-click sample requests** — JSONPlaceholder, Cat Facts, Open-Meteo weather, GitHub API
  and httpbin, all CORS-friendly so they work straight from the browser
- **Request history** — last 20 requests saved in your browser, click to re-run
- **Honest errors** — network/CORS/timeout failures are explained in plain English, including
  why some APIs only work from curl or Postman and not from any browser tool

## Why some APIs fail in a browser

Browsers enforce **CORS**: an API must explicitly allow browser pages to read its responses.
Many APIs don't — they expect server-to-server calls. FetchLab explains that instead of
showing a cryptic "Failed to fetch", and the sample requests use APIs that welcome browser
calls.

## Tech stack

- **Next.js 14** (App Router) + **React 18** + **TypeScript**
- **Tailwind CSS**
- Fully client-side — requests go directly from your browser to the API via `fetch()`;
  there is no server, no database and no API key

## Run it locally

```bash
npm install
npm run dev
# open http://localhost:3000
```

## Tests

The request helpers in `lib/apiclient.ts` are covered by unit tests:

```bash
npx tsx test-lib.mts
```
