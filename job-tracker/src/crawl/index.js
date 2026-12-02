// Crawl orchestrator: run sources -> normalize -> role-match -> dedupe -> store.
// Never submits anything anywhere. Per-source errors are isolated.
import { makeHttpClient } from './http.js';
import { duplicateKey } from './normalize.js';
import { matchRole } from '../roles.js';

import * as greenhouse from './sources/greenhouse.js';
import * as lever from './sources/lever.js';
import * as ashby from './sources/ashby.js';
import * as smartrecruiters from './sources/smartrecruiters.js';
import * as workable from './sources/workable.js';
import * as hackernews from './sources/hackernews.js';
import * as remoteok from './sources/remoteok.js';
import * as weworkremotely from './sources/weworkremotely.js';
import * as rss from './sources/rss.js';

export const ATS_SOURCES = { greenhouse, lever, ashby, smartrecruiters, workable };

export async function runCrawl(store, { only = null, dryRun = false, concurrency = 2, log = () => {} } = {}) {
  const http = makeHttpClient({ contact: store.db.settings?.userAgentContact || '' });
  const roleConfig = store.db.settings?.roleMatching || {};
  const sourcesCfg = store.db.sources || {};
  const disabled = new Set(sourcesCfg.disabled || []);

  const roleFilter = (j) => matchRole(j.title, { department: j.department || '', team: j.team || '', config: roleConfig }).match;

  const tasks = [];

  // Company career pages via known public ATS APIs.
  for (const c of sourcesCfg.companies || []) {
    if (disabled.has(c.ats) || disabled.has(`${c.ats}:${c.token}`)) continue;
    if (only && only !== c.ats && only !== 'companies') continue;
    const mod = ATS_SOURCES[c.ats];
    if (!mod) { log(`skip: unknown ATS "${c.ats}" for ${c.token}`); continue; }
    tasks.push({ key: `${c.ats}:${c.token}`, source: c.ats, run: () => mod.fetchJobs({ token: c.token, http, jobFilter: roleFilter }) });
  }

  // Aggregator boards.
  const boards = [
    { name: 'hackernews', on: sourcesCfg.hnWhoIsHiring !== false, mod: hackernews, args: { http, jobFilter: roleFilter } },
    { name: 'remoteok', on: sourcesCfg.remoteok !== false, mod: remoteok, args: { http, jobFilter: roleFilter } },
    { name: 'weworkremotely', on: sourcesCfg.weworkremotely !== false, mod: weworkremotely, args: { http, jobFilter: roleFilter } },
  ];
  for (const b of boards) {
    if (!b.on || disabled.has(b.name)) continue;
    if (only && only !== b.name) continue;
    tasks.push({ key: b.name, source: b.name, run: () => b.mod.fetchJobs(b.args) });
  }

  // User-added RSS feeds.
  for (const feed of sourcesCfg.rssFeeds || []) {
    if (only && only !== 'rss') continue;
    if (disabled.has('rss')) continue;
    tasks.push({
      key: `rss:${feed.url}`,
      source: 'rss',
      run: () => rss.fetchJobs({ url: feed.url, http, sourceName: 'rss', companyHint: feed.company || '', jobFilter: roleFilter, attribution: `RSS feed ${feed.url}` }),
    });
  }

  // Run with bounded concurrency; per-source errors are isolated.
  const perSource = [];
  const jobBags = [];
  let idx = 0;
  async function worker() {
    while (idx < tasks.length) {
      const task = tasks[idx++];
      const startedAt = new Date().toISOString();
      try {
        const jobs = await task.run();
        perSource.push({ key: task.key, ok: true, count: jobs.length });
        jobBags.push(...jobs);
        store.db.crawlState[task.key] = { lastRunAt: startedAt, ok: true, count: jobs.length, error: null };
        log(`ok   ${task.key}: ${jobs.length} matching`);
      } catch (err) {
        perSource.push({ key: task.key, ok: false, error: err.message });
        store.db.crawlState[task.key] = { lastRunAt: startedAt, ok: false, count: 0, error: err.message };
        log(`FAIL ${task.key}: ${err.message}`);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));

  // Central role re-check + intra-run id dedupe.
  const matched = [];
  const seenIds = new Set();
  for (const job of jobBags) {
    const m = matchRole(job.title, { department: job.department || '', team: job.team || '', config: roleConfig });
    job.match = m;
    if (!m.match || seenIds.has(job.id)) continue;
    seenIds.add(job.id);
    matched.push(job);
  }

  // Cross-source + cross-run dedupe keyed by company|title|location.
  const existingDup = new Map();
  for (const j of Object.values(store.db.jobs)) existingDup.set(duplicateKey(j), j.id);

  const summary = { sources: perSource, scanned: jobBags.length, matched: matched.length, added: 0, updated: 0, duplicates: 0 };

  if (!dryRun) {
    const dupSeen = new Set();
    for (const job of matched) {
      const dk = duplicateKey(job);
      if (dupSeen.has(dk)) { summary.duplicates++; continue; }
      const existingId = existingDup.get(dk);
      if (existingId && existingId !== job.id && !store.db.jobs[job.id]) { summary.duplicates++; continue; }
      dupSeen.add(dk);
      const { isNew } = store.upsertJob(job);
      if (isNew) summary.added++; else summary.updated++;
    }
    store.db.crawlState.lastCrawl = { at: new Date().toISOString(), added: summary.added, updated: summary.updated, duplicates: summary.duplicates };
    await store.save();
  }

  return { summary, jobs: matched };
}
