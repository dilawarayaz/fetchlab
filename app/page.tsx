"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  METHODS,
  PRESETS,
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
  type HttpMethod,
  type HistoryEntry,
  type KeyValueRow,
  type PresetRequest,
} from "../lib/apiclient";

const METHOD_STYLE: Record<HttpMethod, string> = {
  GET: "bg-emerald-600 text-white",
  POST: "bg-amber-500 text-white",
  PUT: "bg-sky-600 text-white",
  PATCH: "bg-violet-600 text-white",
  DELETE: "bg-rose-600 text-white",
  HEAD: "bg-slate-500 text-white",
  OPTIONS: "bg-slate-400 text-white",
};

const HISTORY_KEY = "fetchlab-history-v1";
const LAST_KEY = "fetchlab-last-v1";

interface ResponseState {
  status: number;
  statusText: string;
  ms: number;
  size: number;
  headers: { key: string; value: string }[];
  body: string;
  finalUrl: string;
}

interface ErrorState {
  title: string;
  detail: string;
}

type Tab = "params" | "headers" | "body" | "auth";
type ViewTab = "pretty" | "raw" | "headers";

const EMPTY_ROW = (): KeyValueRow => ({ key: "", value: "", enabled: true });

const TOKEN_CLS: Record<string, string> = {
  key: "text-sky-300",
  str: "text-emerald-300",
  num: "text-amber-300",
  bool: "text-violet-300",
  null: "text-rose-300",
  punct: "text-slate-400",
  plain: "text-slate-200",
};

export default function Home() {
  const [method, setMethod] = useState<HttpMethod>("GET");
  const [url, setUrl] = useState("https://jsonplaceholder.typicode.com/users");
  const [params, setParams] = useState<KeyValueRow[]>([EMPTY_ROW()]);
  const [headers, setHeaders] = useState<KeyValueRow[]>([
    { key: "Accept", value: "application/json", enabled: true },
    EMPTY_ROW(),
  ]);
  const [body, setBody] = useState("");
  const [bodyType, setBodyType] = useState<"none" | "json" | "text">("none");
  const [tab, setTab] = useState<Tab>("params");
  const [authType, setAuthType] = useState<"none" | "bearer" | "basic">("none");
  const [bearer, setBearer] = useState("");
  const [basicUser, setBasicUser] = useState("");
  const [basicPass, setBasicPass] = useState("");

  const [sending, setSending] = useState(false);
  const [response, setResponse] = useState<ResponseState | null>(null);
  const [error, setError] = useState<ErrorState | null>(null);
  const [viewTab, setViewTab] = useState<ViewTab>("pretty");
  const [formError, setFormError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  // Load history + last request once (client only).
  useEffect(() => {
    try {
      const h = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
      if (Array.isArray(h)) setHistory(h.slice(0, 20));
      const last = JSON.parse(localStorage.getItem(LAST_KEY) || "null");
      if (last) {
        if (last.method) setMethod(last.method);
        if (last.url) setUrl(last.url);
        if (Array.isArray(last.params)) setParams(last.params);
        if (Array.isArray(last.headers)) setHeaders(last.headers);
        if (typeof last.body === "string") setBody(last.body);
        if (last.bodyType) setBodyType(last.bodyType);
      }
    } catch {
      /* corrupted storage — start fresh */
    }
  }, []);

  const saveHistory = useCallback((entry: HistoryEntry) => {
    setHistory((prev) => {
      const next = [entry, ...prev.filter((h) => h.url !== entry.url || h.method !== entry.method)].slice(0, 20);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        /* storage full/blocked — history is a nice-to-have */
      }
      return next;
    });
  }, []);

  const effectiveHeaders = useMemo(() => {
    const rows = [...headers];
    if (authType === "bearer" && bearer.trim()) {
      rows.push({ key: "Authorization", value: `Bearer ${bearer.trim()}`, enabled: true });
    }
    if (authType === "basic" && basicUser) {
      rows.push({ key: "Authorization", value: basicAuthHeader(basicUser, basicPass), enabled: true });
    }
    if (bodyType === "json" && body.trim() && !rows.some((r) => r.enabled && r.key.trim().toLowerCase() === "content-type")) {
      rows.push({ key: "Content-Type", value: "application/json", enabled: true });
    }
    return rows;
  }, [headers, authType, bearer, basicUser, basicPass, bodyType, body]);

  const finalUrl = useMemo(() => {
    try {
      return buildUrl(url, params);
    } catch {
      return url;
    }
  }, [url, params]);

  const curlCommand = useMemo(
    () => buildCurl(method, finalUrl, effectiveHeaders, body, bodyType),
    [method, finalUrl, effectiveHeaders, body, bodyType],
  );

  const send = useCallback(async () => {
    const urlError = validateUrl(url);
    if (urlError) {
      setFormError(urlError);
      return;
    }
    const bodyError = validateBody(body, bodyType);
    if (bodyError) {
      setFormError(bodyError);
      setTab("body");
      return;
    }
    setFormError(null);
    setError(null);
    setResponse(null);
    setSending(true);

    let target: string;
    try {
      target = buildUrl(url, params);
    } catch {
      setFormError("That doesn't look like a valid URL.");
      setSending(false);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    const timeout = setTimeout(() => controller.abort(), 30000);
    const started = performance.now();

    try {
      const init: RequestInit = {
        method,
        headers: headersToRecord(effectiveHeaders),
        signal: controller.signal,
      };
      if (method !== "GET" && method !== "HEAD" && bodyType !== "none" && body.trim()) {
        init.body = body;
      }
      const res = await fetch(target, init);
      const ms = performance.now() - started;
      const text = await res.text();
      const respHeaders: { key: string; value: string }[] = [];
      res.headers.forEach((value, key) => respHeaders.push({ key, value }));
      setResponse({
        status: res.status,
        statusText: res.statusText,
        ms,
        size: new TextEncoder().encode(text).length,
        headers: respHeaders,
        body: text,
        finalUrl: res.url || target,
      });
      saveHistory({ id: `${Date.now()}`, method, url: target, status: res.status, ms, at: Date.now() });
    } catch (e) {
      const ms = performance.now() - started;
      setError(explainFetchError(e));
      saveHistory({ id: `${Date.now()}`, method, url: target, status: null, ms, at: Date.now() });
    } finally {
      clearTimeout(timeout);
      setSending(false);
    }

    try {
      localStorage.setItem(
        LAST_KEY,
        JSON.stringify({ method, url, params, headers, body, bodyType }),
      );
    } catch {
      /* ignore */
    }
  }, [url, params, headers, body, bodyType, method, effectiveHeaders, saveHistory]);

  const loadPreset = (p: PresetRequest) => {
    setMethod(p.method);
    setUrl(p.url);
    // Split any query string in the preset URL into param rows.
    try {
      const u = new URL(p.url);
      const rows: KeyValueRow[] = [];
      u.searchParams.forEach((v, k) => rows.push({ key: k, value: v, enabled: true }));
      setParams(rows.length ? [...rows, EMPTY_ROW()] : [EMPTY_ROW()]);
      setUrl(u.origin + u.pathname);
    } catch {
      setParams([EMPTY_ROW()]);
    }
    setHeaders(p.headers.length ? [...p.headers, EMPTY_ROW()] : [
      { key: "Accept", value: "application/json", enabled: true },
      EMPTY_ROW(),
    ]);
    setBody(p.body);
    setBodyType(p.bodyType);
    setAuthType("none");
    setResponse(null);
    setError(null);
    setFormError(null);
  };

  const loadHistory = (h: HistoryEntry) => {
    setMethod(h.method);
    setUrl(h.url);
    setParams([EMPTY_ROW()]);
    setResponse(null);
    setError(null);
    setFormError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied("Copy failed — select the text manually");
      setTimeout(() => setCopied(null), 2500);
    }
  };

  const downloadResponse = () => {
    if (!response) return;
    const isJson = looksLikeJson(response.body);
    const blob = new Blob([response.body], { type: isJson ? "application/json" : "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = isJson ? "fetchlab-response.json" : "fetchlab-response.txt";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const formatBodyJson = () => {
    const r = prettyJson(body);
    if (r.ok) {
      setBody(r.formatted);
      setFormError(null);
    } else {
      setFormError(`Body is not valid JSON: ${r.error}`);
    }
  };

  const updateRow = (
    rows: KeyValueRow[],
    setRows: (r: KeyValueRow[]) => void,
    i: number,
    field: keyof KeyValueRow,
    value: string | boolean,
  ) => {
    const next = rows.map((r, idx) => (idx === i ? { ...r, [field]: value } : r));
    if (i === rows.length - 1 && next[i].key.trim()) next.push(EMPTY_ROW());
    setRows(next);
  };

  const removeRow = (rows: KeyValueRow[], setRows: (r: KeyValueRow[]) => void, i: number) => {
    if (rows.length <= 1) {
      setRows([EMPTY_ROW()]);
      return;
    }
    setRows(rows.filter((_, idx) => idx !== i));
  };

  const renderRows = (rows: KeyValueRow[], setRows: (r: KeyValueRow[]) => void, label: string) => (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={r.enabled}
            onChange={(e) => updateRow(rows, setRows, i, "enabled", e.target.checked)}
            className="h-4 w-4 shrink-0 accent-indigo-600"
            aria-label={`Enable ${label} row ${i + 1}`}
          />
          <input
            value={r.key}
            onChange={(e) => updateRow(rows, setRows, i, "key", e.target.value)}
            placeholder="Key"
            className="w-1/3 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:opacity-40"
            disabled={!r.enabled}
          />
          <input
            value={r.value}
            onChange={(e) => updateRow(rows, setRows, i, "value", e.target.value)}
            placeholder="Value"
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:opacity-40"
            disabled={!r.enabled}
          />
          <button
            onClick={() => removeRow(rows, setRows, i)}
            className="shrink-0 rounded-lg px-2 py-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
            aria-label={`Remove ${label} row ${i + 1}`}
          >
            ✕
          </button>
        </div>
      ))}
      <p className="text-xs text-slate-400">
        Tip: type in the last row to add another {label.toLowerCase()} — untick a row to skip it without deleting it.
      </p>
    </div>
  );

  const info = response ? statusInfo(response.status) : null;
  const bodyCheck = bodyType === "json" && body.trim() ? prettyJson(body) : null;
  const pretty = response && looksLikeJson(response.body) ? prettyJson(response.body) : null;
  const shownBody = viewTab === "pretty" && pretty?.ok ? pretty.formatted : response?.body ?? "";
  const tokens = viewTab === "pretty" && pretty?.ok ? highlightJson(shownBody) : null;

  const toneBadge =
    info?.tone === "ok"
      ? "bg-emerald-100 text-emerald-800"
      : info?.tone === "redirect"
        ? "bg-sky-100 text-sky-800"
        : info?.tone === "client"
          ? "bg-amber-100 text-amber-800"
          : info?.tone === "server"
            ? "bg-rose-100 text-rose-800"
            : "bg-slate-100 text-slate-800";

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      {/* Header */}
      <header className="mb-6 text-center">
        <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-indigo-100 px-3 py-1 text-xs font-semibold text-indigo-700">
          <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
          100% client-side — requests go straight from your browser
        </div>
        <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
          Fetch<span className="text-indigo-600">Lab</span>
        </h1>
        <p className="mx-auto mt-2 max-w-xl text-slate-600">
          A REST API client that lives in your browser. Build a request, hit send, and read the
          response — status, timing, headers and a pretty JSON view. No sign-up, nothing uploaded.
        </p>
      </header>

      {/* Sample requests */}
      <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-1 text-sm font-semibold text-slate-700">Try a sample request — one click</h2>
        <p className="mb-3 text-xs text-slate-500">
          These public APIs allow browser calls, so they always work here. Pick one, then press Send.
        </p>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              onClick={() => loadPreset(p)}
              title={p.blurb}
              className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
            >
              <span className={`mr-1.5 rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${METHOD_STYLE[p.method]}`}>
                {p.method}
              </span>
              {p.label}
            </button>
          ))}
        </div>
      </section>

      {/* Request builder */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row">
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as HttpMethod)}
            className={`w-full rounded-xl px-3 py-3 text-sm font-bold outline-none sm:w-36 ${METHOD_STYLE[method]}`}
            aria-label="HTTP method"
          >
            {METHODS.map((m) => (
              <option key={m} value={m} className="bg-white text-slate-900">
                {m}
              </option>
            ))}
          </select>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") send();
            }}
            placeholder="https://api.example.com/v1/users"
            spellCheck={false}
            className="flex-1 rounded-xl border border-slate-300 px-3 py-3 font-mono text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            aria-label="Request URL"
          />
          <button
            onClick={send}
            disabled={sending}
            className="rounded-xl bg-indigo-600 px-6 py-3 text-sm font-bold text-white transition hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-60"
          >
            {sending ? "Sending…" : "Send ➤"}
          </button>
        </div>
        {finalUrl !== url && (
          <p className="mt-2 break-all font-mono text-xs text-slate-500">
            Final URL: {finalUrl}
          </p>
        )}
        {formError && (
          <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{formError}</p>
        )}

        {/* Tabs */}
        <div className="mt-4 flex gap-1 border-b border-slate-200">
          {(["params", "headers", "body", "auth"] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-t-lg px-4 py-2 text-sm font-semibold capitalize transition ${
                tab === t
                  ? "border-b-2 border-indigo-600 text-indigo-700"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {t}
              {t === "params" && params.some((p) => p.enabled && p.key.trim()) && (
                <span className="ml-1.5 rounded-full bg-indigo-100 px-1.5 text-[10px] text-indigo-700">
                  {params.filter((p) => p.enabled && p.key.trim()).length}
                </span>
              )}
              {t === "headers" && headers.some((h) => h.enabled && h.key.trim()) && (
                <span className="ml-1.5 rounded-full bg-indigo-100 px-1.5 text-[10px] text-indigo-700">
                  {headers.filter((h) => h.enabled && h.key.trim()).length}
                </span>
              )}
              {t === "body" && bodyType !== "none" && (
                <span className="ml-1.5 rounded-full bg-indigo-100 px-1.5 text-[10px] text-indigo-700">●</span>
              )}
            </button>
          ))}
        </div>

        <div className="pt-4">
          {tab === "params" && renderRows(params, setParams, "Params")}
          {tab === "headers" && (
            <div>
              {renderRows(headers, setHeaders, "Headers")}
              <div className="mt-3 flex flex-wrap gap-2">
                {["Content-Type: application/json", "Accept: application/json", "Authorization: Bearer …"].map((h) => (
                  <button
                    key={h}
                    onClick={() => {
                      const [k, v] = h.split(": ");
                      setHeaders((prev) => {
                        const rows = prev.filter((r) => r.key.trim() || r.value.trim());
                        return [...rows, { key: k, value: v === "Bearer …" ? "Bearer " : v, enabled: true }, EMPTY_ROW()];
                      });
                    }}
                    className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-600 hover:bg-slate-100"
                  >
                    + {h}
                  </button>
                ))}
              </div>
            </div>
          )}
          {tab === "body" && (
            <div>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {(["none", "json", "text"] as const).map((bt) => (
                  <label key={bt} className="flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 has-[:checked]:border-indigo-500 has-[:checked]:bg-indigo-50 has-[:checked]:text-indigo-700">
                    <input
                      type="radio"
                      name="bodyType"
                      checked={bodyType === bt}
                      onChange={() => setBodyType(bt)}
                      className="accent-indigo-600"
                    />
                    {bt === "none" ? "No body" : bt === "json" ? "JSON" : "Raw text"}
                  </label>
                ))}
                {bodyType === "json" && (
                  <button
                    onClick={formatBodyJson}
                    className="ml-auto rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                  >
                    Format JSON
                  </button>
                )}
              </div>
              {bodyType === "none" ? (
                <p className="rounded-lg bg-slate-50 px-3 py-3 text-sm text-slate-500">
                  GET and HEAD requests normally have no body. Switch to JSON or Raw text to send one
                  with {method}.
                </p>
              ) : (
                <textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={7}
                  spellCheck={false}
                  placeholder={bodyType === "json" ? '{\n  "key": "value"\n}' : "Raw request body…"}
                  className="w-full rounded-xl border border-slate-300 bg-slate-900 p-3 font-mono text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-indigo-500"
                />
              )}
              {bodyCheck && (
                <p className="mt-2 text-xs text-slate-500">
                  {bodyCheck.ok
                    ? "✓ Valid JSON — ready to send."
                    : `⚠ Not valid JSON yet: ${bodyCheck.error}`}
                </p>
              )}
            </div>
          )}
          {tab === "auth" && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {(["none", "bearer", "basic"] as const).map((a) => (
                  <label key={a} className="flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5 text-sm font-medium capitalize text-slate-700 has-[:checked]:border-indigo-500 has-[:checked]:bg-indigo-50 has-[:checked]:text-indigo-700">
                    <input
                      type="radio"
                      name="authType"
                      checked={authType === a}
                      onChange={() => setAuthType(a)}
                      className="accent-indigo-600"
                    />
                    {a === "none" ? "No auth" : a === "bearer" ? "Bearer token" : "Basic auth"}
                  </label>
                ))}
              </div>
              {authType === "bearer" && (
                <input
                  value={bearer}
                  onChange={(e) => setBearer(e.target.value)}
                  placeholder="Paste your token — sent as Authorization: Bearer <token>"
                  spellCheck={false}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                />
              )}
              {authType === "basic" && (
                <div className="flex gap-2">
                  <input
                    value={basicUser}
                    onChange={(e) => setBasicUser(e.target.value)}
                    placeholder="Username"
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                  />
                  <input
                    value={basicPass}
                    onChange={(e) => setBasicPass(e.target.value)}
                    placeholder="Password"
                    type="password"
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                  />
                </div>
              )}
              <p className="text-xs leading-relaxed text-slate-500">
                Auth is only ever sent to the URL you entered, straight from your browser. Tokens are
                never stored — only the last request&apos;s URL and settings are remembered locally.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* cURL */}
      <section className="mt-4 rounded-2xl border border-slate-200 bg-slate-900 p-4 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-200">Same request as cURL</h2>
          <button
            onClick={() => copy(curlCommand, "cURL")}
            className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            {copied === "cURL" ? "✓ Copied" : "Copy cURL"}
          </button>
        </div>
        <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-xs leading-relaxed text-emerald-300">
          {curlCommand}
        </pre>
      </section>

      {/* Response */}
      {sending && (
        <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-4 border-indigo-200 border-t-indigo-600" />
          <p className="text-sm font-medium text-slate-600">Waiting for the server…</p>
        </section>
      )}

      {error && (
        <section className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-5 shadow-sm">
          <h2 className="text-base font-bold text-rose-800">⚠ {error.title}</h2>
          <p className="mt-1 text-sm leading-relaxed text-rose-700">{error.detail}</p>
          <p className="mt-3 text-xs text-rose-500">
            Nothing was sent to any FetchLab server — there isn&apos;t one. The request went directly
            from your browser to the API.
          </p>
        </section>
      )}

      {response && info && (
        <section className="mt-4 rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-3 sm:px-5">
            <span className={`rounded-full px-3 py-1 text-sm font-bold ${toneBadge}`}>
              {info.label}
              {response.statusText ? ` — ${response.statusText}` : ""}
            </span>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              ⏱ {formatMs(response.ms)}
            </span>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              {formatBytes(response.size)}
            </span>
            <span className="hidden text-xs text-slate-500 sm:inline">{info.plain}</span>
            <div className="ml-auto flex gap-2">
              <button
                onClick={() => copy(response.body, "Response")}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {copied === "Response" ? "✓ Copied" : "Copy body"}
              </button>
              <button
                onClick={downloadResponse}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Download
              </button>
            </div>
          </div>

          <div className="flex gap-1 border-b border-slate-200 px-4 sm:px-5">
            {(["pretty", "raw", "headers"] as ViewTab[]).map((t) => (
              <button
                key={t}
                onClick={() => setViewTab(t)}
                className={`px-3 py-2 text-sm font-semibold capitalize ${
                  viewTab === t ? "border-b-2 border-indigo-600 text-indigo-700" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {t === "pretty" ? "Pretty" : t === "raw" ? "Raw" : `Headers (${response.headers.length})`}
              </button>
            ))}
          </div>

          <div className="max-h-[480px] overflow-auto bg-slate-900 p-4">
            {viewTab === "headers" ? (
              <table className="w-full text-left text-xs">
                <tbody>
                  {response.headers.map((h, i) => (
                    <tr key={i} className="border-b border-slate-800 align-top">
                      <td className="py-1.5 pr-3 font-mono font-semibold text-sky-300">{h.key}</td>
                      <td className="break-all py-1.5 font-mono text-slate-200">{h.value}</td>
                    </tr>
                  ))}
                  {response.headers.length === 0 && (
                    <tr>
                      <td className="py-2 text-slate-400">No headers were readable (the browser hides some for security).</td>
                    </tr>
                  )}
                </tbody>
              </table>
            ) : tokens ? (
              <pre className="whitespace-pre-wrap break-words font-mono text-[13px] leading-relaxed">
                {tokens.map((t, i) => (
                  <span key={i} className={TOKEN_CLS[t.cls]}>
                    {t.text}
                  </span>
                ))}
              </pre>
            ) : (
              <pre className="whitespace-pre-wrap break-words font-mono text-[13px] leading-relaxed text-slate-200">
                {shownBody || "(empty response body)"}
              </pre>
            )}
          </div>
          {viewTab === "pretty" && response.body && !pretty?.ok && looksLikeJson(response.body) === false && (
            <p className="border-t border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-500">
              This response isn&apos;t JSON, so it&apos;s shown as plain text.
            </p>
          )}
        </section>
      )}

      {/* History */}
      {history.length > 0 && (
        <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-700">Request history</h2>
            <button
              onClick={() => {
                setHistory([]);
                try {
                  localStorage.removeItem(HISTORY_KEY);
                } catch {
                  /* ignore */
                }
              }}
              className="text-xs font-semibold text-rose-600 hover:underline"
            >
              Clear all
            </button>
          </div>
          <ul className="divide-y divide-slate-100">
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${METHOD_STYLE[h.method]}`}>
                  {h.method}
                </span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${h.status === null ? "bg-rose-100 text-rose-700" : h.status < 400 ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                  {h.status === null ? "failed" : h.status}
                </span>
                <button
                  onClick={() => loadHistory(h)}
                  className="min-w-0 flex-1 truncate text-left font-mono text-xs text-slate-700 hover:text-indigo-700 hover:underline"
                  title={h.url}
                >
                  {h.url}
                </button>
                <span className="text-[11px] text-slate-400">
                  {h.ms !== null ? formatMs(h.ms) : ""} · {new Date(h.at).toLocaleTimeString()}
                </span>
                <button
                  onClick={() => setHistory((prev) => prev.filter((x) => x.id !== h.id))}
                  className="text-slate-300 hover:text-rose-600"
                  aria-label="Delete history entry"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-400">
            History lives only in this browser (localStorage) — click any entry to load it again.
          </p>
        </section>
      )}

      {/* Explainer */}
      <section className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-2 text-base font-bold text-slate-800">Why do some APIs fail here?</h2>
          <p className="text-sm leading-relaxed text-slate-600">
            Browsers enforce <strong>CORS</strong>: an API must explicitly allow browser pages to read
            its responses. Many APIs don&apos;t — they expect server-to-server calls. That&apos;s why
            FetchLab explains the failure instead of showing a cryptic error, and why the samples use
            APIs that welcome browser requests. The same URL will usually work from curl or Postman.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-2 text-base font-bold text-slate-800">What you can do with it</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-slate-600">
            <li>Test any public API before writing a line of code</li>
            <li>Inspect real status codes, headers and timing</li>
            <li>Copy the request as cURL and paste it into your terminal</li>
            <li>Re-run yesterday&apos;s requests from history</li>
          </ul>
        </div>
      </section>

      <footer className="mt-8 text-center text-xs text-slate-400">
        FetchLab — built with Next.js, React, TypeScript &amp; Tailwind CSS · Free forever · Your
        requests never touch a FetchLab server, because there isn&apos;t one.
      </footer>
    </main>
  );
}
