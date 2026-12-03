// Polite HTTP client. Node 20 global fetch. Identifies itself, per-host
// serialization + min delay, timeouts, retry w/ backoff on 429/5xx, Retry-After,
// optional robots.txt check. Never defeats bot protection.
import { robotsAllows } from './robots.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hostQueues = new Map();

export function makeHttpClient({ userAgent = null, contact = '', timeoutMs = 20000, maxRetries = 2, minDelayMs = 750, checkRobots = true, fetchImpl = fetch } = {}) {
  const ua = userAgent || `job-tracker/1.0 (personal job-search; respects robots.txt; ${contact || 'no contact set'})`;

  async function scheduledFetch(url, init) {
    const host = new URL(url).host;
    let q = hostQueues.get(host);
    if (!q) { q = { chain: Promise.resolve(), lastAt: 0 }; hostQueues.set(host, q); }
    const run = async () => {
      const wait = Math.max(0, q.lastAt + minDelayMs - Date.now());
      if (wait > 0) await sleep(wait);
      q.lastAt = Date.now();
      return rawFetch(url, init, { ua, timeoutMs, maxRetries, fetchImpl });
    };
    const p = q.chain.then(run, run); q.chain = p.then(() => undefined, () => undefined); return p;
  }

  async function get(url, { headers = {} } = {}) {
    if (checkRobots) {
      const allowed = await robotsAllows(url, { userAgent: ua, timeoutMs: Math.min(timeoutMs, 8000), fetchImpl,
        fetchText: async (u) => (await rawFetch(u, { headers: {} }, { ua, timeoutMs, maxRetries: 0, fetchImpl })).text });
      if (!allowed) { const err = new Error(`robots.txt disallows ${url}`); err.code = 'ROBOTS_DISALLOWED'; throw err; }
    }
    return scheduledFetch(url, { method: 'GET', headers: { Accept: '*/*', ...headers } });
  }

  return { get, userAgent: ua };
}

async function rawFetch(url, init, { ua, timeoutMs, maxRetries, fetchImpl }) {
  let lastErr;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, { ...init, headers: { 'User-Agent': ua, ...(init.headers || {}) }, signal: controller.signal, redirect: 'follow' });
      clearTimeout(timer);
      if (res.status === 429 || res.status >= 500) {
        const retryAfterMs = parseRetryAfter(res.headers.get('retry-after'));
        if (attempt < maxRetries) { await sleep(retryAfterMs ?? backoff(attempt)); continue; }
      }
      const text = await res.text();
      if (!res.ok) { const err = new Error(`HTTP ${res.status} for ${url}`); err.status = res.status; err.body = text.slice(0, 500); throw err; }
      return { status: res.status, headers: res.headers, text, json: tryJson(text) };
    } catch (err) {
      clearTimeout(timer); lastErr = err;
      if (err && err.status && err.status < 500 && err.status !== 429) throw err;
      if (attempt < maxRetries) { await sleep(backoff(attempt)); continue; }
      throw err;
    }
  }
  throw lastErr;
}

function backoff(attempt) { return 500 * Math.pow(2, attempt) + Math.floor(Math.random() * 200); }
function parseRetryAfter(v) { if (!v) return null; const secs = Number(v); if (!Number.isNaN(secs)) return Math.max(0, secs * 1000); const date = Date.parse(v); return Number.isNaN(date) ? null : Math.max(0, date - Date.now()); }
function tryJson(text) { try { return JSON.parse(text); } catch { return null; } }
