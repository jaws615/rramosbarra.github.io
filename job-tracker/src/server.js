// Local web UI server. 127.0.0.1 only. No external calls from the page.
// Serves static UI + a small JSON API over the Store. Nothing is submitted anywhere.
import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPLICATION_STATUSES } from './store.js';
import { runCrawl } from './crawl/index.js';
import { buildKit, kitDirName } from './apply/kit.js';
import { profileGaps } from './profile.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.join(__dirname, '..', 'web');

const CONTENT_TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };

export async function serve(store, { port = 4173, host = '127.0.0.1' } = {}) {
  const server = http.createServer(async (req, res) => {
    try {
      await route(store, req, res);
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
  });
  await new Promise((resolve) => server.listen(port, host, resolve));
  console.log(`job-tracker UI: http://${host}:${port}  (local only; nothing is submitted anywhere)`);
  console.log(`data dir: ${store.dir}`);
  return server;
}

async function route(store, req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;

  // ---- JSON API ----
  if (p === '/api/jobs' && req.method === 'GET') {
    const status = url.searchParams.get('status') || null;
    const query = url.searchParams.get('query') || null;
    return sendJson(res, 200, store.listJobs({ status, query }).map((j) => publicJob(store, j)));
  }
  if (p === '/api/statuses') return sendJson(res, 200, APPLICATION_STATUSES);
  if (p === '/api/sources') return sendJson(res, 200, { sources: store.db.sources, crawlState: store.db.crawlState });
  if (p === '/api/profile' && req.method === 'GET') {
    return sendJson(res, 200, { profile: store.db.profile, gaps: profileGaps(store.db.profile || {}), drafter: store.db.settings?.drafter || 'template' });
  }
  if (p === '/api/profile' && req.method === 'POST') {
    const body = await readBody(req);
    const patch = JSON.parse(body || '{}');
    store.db.profile = deepMerge(store.db.profile || {}, patch);
    await store.save();
    return sendJson(res, 200, { ok: true, gaps: profileGaps(store.db.profile) });
  }
  if (p === '/api/settings' && req.method === 'POST') {
    const body = JSON.parse(await readBody(req) || '{}');
    store.db.settings = { ...(store.db.settings || {}), ...body };
    await store.save();
    return sendJson(res, 200, { ok: true });
  }

  const jobMatch = p.match(/^\/api\/jobs\/([a-f0-9]+)$/);
  if (jobMatch) {
    const job = store.getJob(jobMatch[1]);
    if (!job) return sendJson(res, 404, { error: 'no such job' });
    if (req.method === 'GET') return sendJson(res, 200, { job, application: store.applicationFor(job.id) });
  }

  const statusMatch = p.match(/^\/api\/jobs\/([a-f0-9]+)\/status$/);
  if (statusMatch && req.method === 'POST') {
    const { status, note } = JSON.parse(await readBody(req) || '{}');
    const app = store.setApplicationStatus(statusMatch[1], status, note || '');
    await store.save();
    return sendJson(res, 200, app);
  }

  const noteMatch = p.match(/^\/api\/jobs\/([a-f0-9]+)\/note$/);
  if (noteMatch && req.method === 'POST') {
    const { note } = JSON.parse(await readBody(req) || '{}');
    const app = store.addApplicationNote(noteMatch[1], note || '');
    await store.save();
    return sendJson(res, 200, app);
  }

  const kitMatch = p.match(/^\/api\/jobs\/([a-f0-9]+)\/kit$/);
  if (kitMatch && req.method === 'POST') {
    const job = store.getJob(kitMatch[1]);
    if (!job) return sendJson(res, 404, { error: 'no such job' });
    const drafter = store.db.settings?.drafter || 'template';
    const outDir = path.join(store.dir, 'kits', kitDirName(job));
    const kit = await buildKit(job, store.db.profile, { outDir, drafterConfig: { kind: drafter } });
    const app = store.getOrCreateApplication(job.id);
    if (app.status === 'saved' || app.status === 'interested') store.setApplicationStatus(job.id, 'preparing', 'kit generated');
    app.artifacts.push({ at: new Date().toISOString(), type: 'kit', dir: outDir });
    await store.save();
    return sendJson(res, 200, { kit, outDir });
  }

  if (p === '/api/crawl' && req.method === 'POST') {
    const summary = await runCrawl(store, { log: () => {} });
    return sendJson(res, 200, summary);
  }

  if (p === '/api/add-company' && req.method === 'POST') {
    const { ats, token, name } = JSON.parse(await readBody(req) || '{}');
    if (!ats || !token) return sendJson(res, 400, { error: 'ats + token required' });
    store.db.sources.companies ??= [];
    store.db.sources.companies = store.db.sources.companies.filter((c) => !(c.ats === ats && c.token === token));
    store.db.sources.companies.push({ ats, token, name: name || token, addedAt: new Date().toISOString() });
    await store.save();
    return sendJson(res, 200, { ok: true });
  }

  // ---- static ----
  let file = p === '/' ? '/index.html' : p;
  file = path.normalize(file).replace(/^([/\\])+/, '');
  const full = path.join(WEB_ROOT, file);
  if (!full.startsWith(WEB_ROOT)) return sendJson(res, 403, { error: 'forbidden' });
  try {
    const data = await fs.readFile(full);
    const ext = path.extname(full).toLowerCase();
    res.writeHead(200, { 'Content-Type': CONTENT_TYPES[ext] || 'application/octet-stream' });
    res.end(data);
  } catch {
    // SPA fallback
    try {
      const data = await fs.readFile(path.join(WEB_ROOT, 'index.html'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(data);
    } catch {
      sendJson(res, 404, { error: 'not found' });
    }
  }
}

function publicJob(store, j) {
  const app = store.applicationFor(j.id);
  return { ...j, application: app, status: app?.status ?? 'saved' };
}

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e6) reject(new Error('body too large')); });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function deepMerge(a, b) {
  const out = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && typeof out[k] === 'object' && out[k]) out[k] = deepMerge(out[k], v);
    else out[k] = v;
  }
  return out;
}
