// Unit tests for lib/apiclient.ts — run with: npx tsx test-lib.mts
import {
  basicAuthHeader,
  buildCurl,
  buildUrl,
  explainFetchError,
  formatBytes,
  formatMs,
  headersToRecord,
  highlightJson,
  looksLikeJson,
  prettyJson,
  statusInfo,
  validateBody,
  validateUrl,
  PRESETS,
} from "./lib/apiclient";

let passed = 0;
let failed = 0;

function check(name: string, cond: boolean, extra?: string) {
  if (cond) {
    passed++;
    console.log(`  PASS ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name}${extra ? " — " + extra : ""}`);
  }
}

// --- URL validation ---
check("empty URL rejected", validateUrl("") !== null);
check("plain word rejected", validateUrl("example.com") !== null);
check("https URL ok", validateUrl("https://api.example.com/v1/users") === null);
check("http URL ok", validateUrl("http://localhost:3000/x") === null);
check("ftp rejected", validateUrl("ftp://example.com") !== null);
check("leading/trailing spaces trimmed", validateUrl("  https://example.com  ") === null);

// --- buildUrl ---
check(
  "params appended",
  buildUrl("https://example.com/a", [
    { key: "q", value: "hello world", enabled: true },
    { key: "page", value: "2", enabled: true },
  ]) === "https://example.com/a?q=hello+world&page=2",
);
check(
  "disabled param skipped",
  buildUrl("https://example.com/a", [
    { key: "q", value: "x", enabled: false },
  ]) === "https://example.com/a",
);
check(
  "existing query kept",
  buildUrl("https://example.com/a?x=1", [{ key: "y", value: "2", enabled: true }]) ===
    "https://example.com/a?x=1&y=2",
);
let threw = false;
try {
  buildUrl("not a url", []);
} catch {
  threw = true;
}
check("invalid base throws", threw);

// --- headers ---
check(
  "headers to record",
  JSON.stringify(
    headersToRecord([
      { key: "Content-Type", value: "application/json", enabled: true },
      { key: "X-Off", value: "1", enabled: false },
      { key: " ", value: "x", enabled: true },
    ]),
  ) === JSON.stringify({ "Content-Type": "application/json" }),
);

// --- cURL ---
const curl = buildCurl(
  "POST",
  "https://example.com/api",
  [{ key: "Content-Type", value: "application/json", enabled: true }],
  '{"a":1}',
  "json",
);
check("curl has method + url", curl.includes("curl -X POST") && curl.includes("https://example.com/api"));
check("curl has header flag", curl.includes("-H 'Content-Type: application/json'"));
check("curl has body flag", curl.includes("-d '{\"a\":1}'"));
const curlGet = buildCurl("GET", "https://example.com/a", [], "", "none");
check("GET curl has no body flag", !curlGet.includes("-d"));

// --- formatting ---
check("bytes 312 B", formatBytes(312) === "312 B");
check("bytes 1.5 KB", formatBytes(1536) === "1.5 KB");
check("bytes 2.0 MB", formatBytes(2 * 1024 * 1024) === "2.0 MB");
check("ms 42", formatMs(42) === "42 ms");
check("ms 1.50 s", formatMs(1500) === "1.50 s");

// --- status info ---
check("200 ok", statusInfo(200).tone === "ok" && statusInfo(200).label === "200 OK");
check("404 client", statusInfo(404).tone === "client" && statusInfo(404).label === "404 Not Found");
check("500 server", statusInfo(500).tone === "server");
check("301 redirect", statusInfo(301).tone === "redirect");
check("unknown status still labelled", statusInfo(418).label === "418");

// --- JSON ---
const pj = prettyJson('{"b":1,"a":[1,2]}');
check("pretty JSON ok", pj.ok && pj.formatted.includes('\n  "b": 1'));
check("invalid JSON reported", !prettyJson("{oops}").ok);
check("looksLikeJson true", looksLikeJson('{"a":1}'));
check("looksLikeJson false for html", !looksLikeJson("<html>hi</html>"));
const toks = highlightJson('{\n  "name": "Ada",\n  "age": 36,\n  "ok": true,\n  "x": null\n}');
check(
  "highlighter finds key/str/num/bool/null",
  toks.some((t) => t.cls === "key" && t.text === '"name"') &&
    toks.some((t) => t.cls === "str" && t.text === '"Ada"') &&
    toks.some((t) => t.cls === "num" && t.text === "36") &&
    toks.some((t) => t.cls === "bool" && t.text === "true") &&
    toks.some((t) => t.cls === "null" && t.text === "null"),
);

// --- auth + body ---
check(
  "basic auth header",
  basicAuthHeader("user", "pass") === "Basic " + Buffer.from("user:pass").toString("base64"),
);
check("valid JSON body ok", validateBody('{"a":1}', "json") === null);
check("invalid JSON body flagged", validateBody("{bad", "json") !== null);
check("empty JSON body ok", validateBody("", "json") === null);

// --- error explanations ---
check(
  "failed to fetch explained as CORS/network",
  explainFetchError(new Error("Failed to fetch")).title.includes("never reached"),
);
check(
  "timeout explained",
  explainFetchError(new Error("The request timed out")).title.includes("timed out"),
);

// --- presets ---
check("6 presets", PRESETS.length === 6);
check(
  "all preset URLs valid",
  PRESETS.every((p) => validateUrl(p.url) === null),
);
check(
  "preset methods valid",
  PRESETS.every((p) => ["GET", "POST"].includes(p.method)),
);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
