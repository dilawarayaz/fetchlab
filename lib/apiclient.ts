// FetchLab — pure helpers for the in-browser REST API client.
// Everything here is framework-free so it can be unit-tested with plain node.

export type HttpMethod =
  | "GET"
  | "POST"
  | "PUT"
  | "PATCH"
  | "DELETE"
  | "HEAD"
  | "OPTIONS";

export const METHODS: HttpMethod[] = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
];

export interface KeyValueRow {
  key: string;
  value: string;
  enabled: boolean;
}

export interface PresetRequest {
  id: string;
  label: string;
  blurb: string;
  method: HttpMethod;
  url: string;
  headers: KeyValueRow[];
  body: string;
  bodyType: "none" | "json" | "text";
}

export interface HistoryEntry {
  id: string;
  method: HttpMethod;
  url: string;
  status: number | null;
  ms: number | null;
  at: number;
}

/** Validate a request URL. Returns a plain-English error or null when OK. */
export function validateUrl(raw: string): string | null {
  const url = raw.trim();
  if (!url) return "Enter a URL first — try one of the sample requests below.";
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "That doesn't look like a valid URL. It needs to start with https:// (or http://).";
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return "Only http:// and https:// URLs can be fetched from a browser.";
  }
  if (!parsed.hostname) return "The URL is missing a host name.";
  return null;
}

/** Append enabled query params to a base URL. Throws on an invalid base URL. */
export function buildUrl(base: string, params: KeyValueRow[]): string {
  const url = new URL(base.trim());
  for (const p of params) {
    if (!p.enabled || !p.key.trim()) continue;
    url.searchParams.append(p.key.trim(), p.value);
  }
  return url.toString();
}

/** Turn header rows into a Headers-init record, dropping empty/disabled rows. */
export function headersToRecord(rows: KeyValueRow[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of rows) {
    if (!r.enabled || !r.key.trim()) continue;
    out[r.key.trim()] = r.value;
  }
  return out;
}

/** Build a copy-paste cURL command for the current request. */
export function buildCurl(
  method: HttpMethod,
  url: string,
  headers: KeyValueRow[],
  body: string,
  bodyType: "none" | "json" | "text",
): string {
  const parts: string[] = [`curl -X ${method} ${shellQuote(url)}`];
  for (const h of headers) {
    if (!h.enabled || !h.key.trim()) continue;
    parts.push(`-H ${shellQuote(`${h.key.trim()}: ${h.value}`)}`);
  }
  if (method !== "GET" && method !== "HEAD" && bodyType !== "none" && body.trim()) {
    parts.push(`-d ${shellQuote(body)}`);
  }
  return parts.join(" \\\n  ");
}

function shellQuote(s: string): string {
  if (/^[A-Za-z0-9_@%+=:,./-]+$/.test(s)) return s;
  return "'" + s.replace(/'/g, `'\\''`) + "'";
}

/** Human-readable byte size, e.g. 1.4 KB, 312 B, 2.1 MB. */
export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "—";
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB"];
  let v = n / 1024;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[u]}`;
}

/** Human-readable duration, e.g. 42 ms, 1.2 s. */
export function formatMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export interface StatusInfo {
  label: string;
  tone: "ok" | "redirect" | "client" | "server" | "unknown";
  plain: string;
}

/** Status code → label + plain-English meaning. */
export function statusInfo(status: number): StatusInfo {
  const known: Record<number, [string, string]> = {
    200: ["OK", "The request succeeded."],
    201: ["Created", "A new resource was created."],
    204: ["No Content", "Success, but the server sent no body back."],
    301: ["Moved Permanently", "The resource moved to a new URL for good."],
    302: ["Found", "The resource temporarily lives at another URL."],
    304: ["Not Modified", "Nothing changed since your last request — use the cached copy."],
    400: ["Bad Request", "The server couldn't understand the request — check the URL, params or body."],
    401: ["Unauthorized", "You need to log in / send credentials first."],
    403: ["Forbidden", "The server understood you, but refuses to answer."],
    404: ["Not Found", "No resource exists at this URL."],
    405: ["Method Not Allowed", "This URL exists, but not for this HTTP method."],
    408: ["Request Timeout", "The server gave up waiting."],
    409: ["Conflict", "The request conflicts with the current state of the resource."],
    422: ["Unprocessable Entity", "The server understood the request but the data failed validation."],
    429: ["Too Many Requests", "You're being rate-limited — slow down and retry later."],
    500: ["Internal Server Error", "Something broke on the server's side."],
    502: ["Bad Gateway", "An upstream server sent an invalid response."],
    503: ["Service Unavailable", "The server is down or overloaded right now."],
    504: ["Gateway Timeout", "An upstream server took too long to respond."],
  };
  const entry = known[status];
  const tone =
    status >= 200 && status < 300
      ? "ok"
      : status >= 300 && status < 400
        ? "redirect"
        : status >= 400 && status < 500
          ? "client"
          : status >= 500
            ? "server"
            : "unknown";
  return {
    label: entry ? `${status} ${entry[0]}` : `${status}`,
    tone,
    plain: entry
      ? entry[1]
      : tone === "ok"
        ? "The request succeeded."
        : "An uncommon status code — check the response body for details.",
  };
}

/** Try to pretty-print a response body as JSON. */
export function prettyJson(
  text: string,
): { ok: true; formatted: string } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(text);
    return { ok: true, formatted: JSON.stringify(parsed, null, 2) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Not valid JSON" };
  }
}

/** Is this body JSON? (content-type hint + parse check) */
export function looksLikeJson(text: string): boolean {
  const t = text.trim();
  return (t.startsWith("{") || t.startsWith("[")) && prettyJson(t).ok;
}

export interface JsonToken {
  text: string;
  cls: "key" | "str" | "num" | "bool" | "null" | "punct" | "plain";
}

/** Tiny JSON syntax highlighter: tokenizes pretty-printed JSON for <span> rendering. */
export function highlightJson(text: string): JsonToken[] {
  const tokens: JsonToken[] = [];
  const re =
    /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|(true|false)|(null)|([{}\[\],:])|(\s+)|(.)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m[1] !== undefined) {
      tokens.push({ text: m[1], cls: m[2] ? "key" : "str" });
      if (m[2]) tokens.push({ text: m[2], cls: "punct" });
    } else if (m[3] !== undefined) tokens.push({ text: m[3], cls: "num" });
    else if (m[4] !== undefined) tokens.push({ text: m[4], cls: "bool" });
    else if (m[5] !== undefined) tokens.push({ text: m[5], cls: "null" });
    else if (m[6] !== undefined) tokens.push({ text: m[6], cls: "punct" });
    else if (m[7] !== undefined) tokens.push({ text: m[7], cls: "plain" });
    else tokens.push({ text: m[8], cls: "plain" });
  }
  return tokens;
}

/** Basic auth header value for a username + password. */
export function basicAuthHeader(user: string, pass: string): string {
  const encoded =
    typeof btoa === "function"
      ? btoa(`${user}:${pass}`)
      : Buffer.from(`${user}:${pass}`, "utf-8").toString("base64");
  return `Basic ${encoded}`;
}

/** Validate the request body before sending. Returns an error string or null. */
export function validateBody(body: string, bodyType: "none" | "json" | "text"): string | null {
  if (bodyType === "none") return null;
  if (bodyType === "json" && body.trim()) {
    const r = prettyJson(body);
    if (!r.ok) return `Body is not valid JSON: ${r.error}`;
  }
  return null;
}

/** Plain-English explanation for a failed fetch (network error / CORS / etc.). */
export function explainFetchError(err: unknown): { title: string; detail: string } {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  if (lower.includes("failed to fetch") || lower.includes("networkerror") || lower.includes("network request failed")) {
    return {
      title: "The request never reached the server",
      detail:
        "The browser blocked it or the network failed. The most common cause is CORS: many APIs refuse requests that come straight from a browser page. Try one of the sample requests (they allow browser calls), or test the same URL in a server-side tool like curl.",
    };
  }
  if (lower.includes("cors")) {
    return {
      title: "Blocked by CORS",
      detail:
        "This API does not send the Access-Control-Allow-Origin header, so browsers refuse to read its response. It may work fine from curl or a server — but not from any browser tool. Pick a CORS-friendly API from the samples.",
    };
  }
  if (lower.includes("aborted") || lower.includes("timeout") || lower.includes("timed out")) {
    return {
      title: "The request timed out",
      detail: "The server took longer than 30 seconds to answer. Try again, or check whether the API is down.",
    };
  }
  if (lower.includes("mixed content") || lower.includes("insecure")) {
    return {
      title: "Mixed content blocked",
      detail:
        "This page is served over HTTPS, so the browser blocks plain http:// requests. Use the https:// version of the URL.",
    };
  }
  return { title: "Request failed", detail: msg || "An unknown error stopped the request." };
}

/** One-click sample requests against public APIs that allow browser calls. */
export const PRESETS: PresetRequest[] = [
  {
    id: "users",
    label: "List users",
    blurb: "GET 10 fake users from JSONPlaceholder",
    method: "GET",
    url: "https://jsonplaceholder.typicode.com/users",
    headers: [],
    body: "",
    bodyType: "none",
  },
  {
    id: "post",
    label: "Create a post",
    blurb: "POST a new blog post (JSONPlaceholder echoes it back)",
    method: "POST",
    url: "https://jsonplaceholder.typicode.com/posts",
    headers: [{ key: "Content-Type", value: "application/json", enabled: true }],
    body: '{\n  "title": "Hello from FetchLab",\n  "body": "My first API call, sent from the browser.",\n  "userId": 1\n}',
    bodyType: "json",
  },
  {
    id: "catfact",
    label: "Random cat fact",
    blurb: "GET a cat fact from catfact.ninja",
    method: "GET",
    url: "https://catfact.ninja/fact",
    headers: [],
    body: "",
    bodyType: "none",
  },
  {
    id: "weather",
    label: "Berlin weather",
    blurb: "GET live weather from Open-Meteo (no key needed)",
    method: "GET",
    url: "https://api.open-meteo.com/v1/forecast?latitude=52.52&longitude=13.41&current=temperature_2m,wind_speed_10m",
    headers: [],
    body: "",
    bodyType: "none",
  },
  {
    id: "github-user",
    label: "GitHub user",
    blurb: "GET a public GitHub profile (api.github.com)",
    method: "GET",
    url: "https://api.github.com/users/octocat",
    headers: [{ key: "Accept", value: "application/vnd.github+json", enabled: true }],
    body: "",
    bodyType: "none",
  },
  {
    id: "httpbin",
    label: "Echo request",
    blurb: "GET httpbin.org — it echoes your headers back",
    method: "GET",
    url: "https://httpbin.org/get",
    headers: [{ key: "X-Demo", value: "fetchlab", enabled: true }],
    body: "",
    bodyType: "none",
  },
];
