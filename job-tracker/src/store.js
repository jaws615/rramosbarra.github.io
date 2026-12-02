// Tiny JSON-file store with atomic writes. No native modules, no database.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export const SCHEMA_VERSION = 1;

export const APPLICATION_STATUSES = [
  'saved',        // found, not yet acted on
  'interested',   // shortlisted by user
  'preparing',    // building kit / tailoring materials
  'ready',        // kit ready, not yet submitted
  'applied',      // application submitted BY THE USER
  'screen',       // recruiter screen / phone screen scheduled or done
  'interview',    // interview loop
  'offer',        // offer received
  'rejected',     // company declined
  'withdrawn',    // user withdrew
  'archived',     // hidden from active lists
  'expired',      // posting closed / no longer available
];

export function defaultDataDir() {
  if (process.env.JOB_TRACKER_HOME) return process.env.JOB_TRACKER_HOME;
  return path.join(process.cwd(), 'data');
}

function emptyDb() {
  return {
    schemaVersion: SCHEMA_VERSION,
    createdAt: new Date().toISOString(),
    profile: null,          // see src/profile.js
    jobs: {},               // id -> Job
    applications: {},       // jobId -> Application
    sources: {              // configured crawl sources
      companies: [],        // [{ats, token, name, addedAt, note}]
      rssFeeds: [],         // [{name, url, addedAt}]
      disabled: [],         // source names disabled
      hnWhoIsHiring: true,
      remoteok: true,
      weworkremotely: true,
    },
    crawlState: {},         // per-source last run info
    settings: {
      roleMatching: null,   // null -> defaults from src/roles.js
      drafter: 'template',  // 'template' | 'opencode'
      userAgentContact: '', // e.g. your email, sent in UA to be polite
    },
  };
}

export class Store {
  constructor(dir) {
    this.dir = dir || defaultDataDir();
    this.dbPath = path.join(this.dir, 'db.json');
    this.db = null;
  }

  async init() {
    await fs.mkdir(this.dir, { recursive: true });
    try {
      const raw = await fs.readFile(this.dbPath, 'utf8');
      this.db = JSON.parse(raw);
      if (!this.db || typeof this.db !== 'object') throw new Error('corrupt db');
      this.db.jobs ??= {};
      this.db.applications ??= {};
      this.db.sources ??= emptyDb().sources;
      this.db.settings ??= emptyDb().settings;
      this.db.crawlState ??= {};
      this.db.profile ??= null;
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        this.db = emptyDb();
        await this.save();
      } else {
        // Back up corrupt file, start fresh, surface clearly.
        const backup = this.dbPath + '.corrupt-' + Date.now();
        try { await fs.copyFile(this.dbPath, backup); } catch {}
        this.db = emptyDb();
        await this.save();
        const e = new Error(`Could not parse ${this.dbPath}; backed up to ${backup} and started fresh. Original error: ${err.message}`);
        e.cause = err;
        throw e;
      }
    }
    return this;
  }

  async save() {
    await fs.mkdir(this.dir, { recursive: true });
    const tmp = this.dbPath + '.tmp-' + process.pid + '-' + Math.random().toString(36).slice(2);
    const data = JSON.stringify(this.db, null, 2);
    await fs.writeFile(tmp, data, 'utf8');
    await fs.rename(tmp, this.dbPath);
  }

  // ---- jobs ----
  upsertJob(job) {
    const existing = this.db.jobs[job.id];
    if (existing) {
      // Never clobber user-owned fields on re-crawl.
      const merged = {
        ...existing,
        ...job,
        status: existing.status ?? job.status ?? 'saved',
        notes: existing.notes ?? '',
        events: existing.events ?? [],
        firstSeenAt: existing.firstSeenAt ?? job.firstSeenAt,
        kit: existing.kit ?? job.kit ?? null,
      };
      this.db.jobs[job.id] = merged;
      return { job: merged, isNew: false };
    }
    this.db.jobs[job.id] = job;
    return { job, isNew: true };
  }

  getJob(id) { return this.db.jobs[id] || null; }

  listJobs({ status = null, source = null, query = null } = {}) {
    let jobs = Object.values(this.db.jobs);
    if (status) jobs = jobs.filter(j => (this.applicationFor(j.id)?.status ?? j.status ?? 'saved') === status);
    if (source) jobs = jobs.filter(j => j.source === source);
    if (query) {
      const q = query.toLowerCase();
      jobs = jobs.filter(j =>
        (j.title || '').toLowerCase().includes(q) ||
        (j.company || '').toLowerCase().includes(q) ||
        (j.location || '').toLowerCase().includes(q) ||
        (j.description || '').toLowerCase().includes(q));
    }
    jobs.sort((a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0) || (b.capturedAt || '').localeCompare(a.capturedAt || ''));
    return jobs;
  }

  // ---- applications ----
  applicationFor(jobId) { return this.db.applications[jobId] || null; }

  getOrCreateApplication(jobId) {
    let app = this.db.applications[jobId];
    if (!app) {
      app = {
        jobId,
        status: 'saved',
        notes: '',
        events: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        appliedAt: null,
        artifacts: [],   // files generated (kit.md, cover letter, prefill.js...)
        answersSnapshot: null,
      };
      this.db.applications[jobId] = app;
    }
    return app;
  }

  setApplicationStatus(jobId, status, note = '') {
    if (!APPLICATION_STATUSES.includes(status)) {
      throw new Error(`Unknown status "${status}". Valid: ${APPLICATION_STATUSES.join(', ')}`);
    }
    const app = this.getOrCreateApplication(jobId);
    const from = app.status;
    app.status = status;
    app.updatedAt = new Date().toISOString();
    if (status === 'applied' && !app.appliedAt) app.appliedAt = app.updatedAt;
    app.events.push({ at: app.updatedAt, type: 'status', from, to: status, note: note || '' });
    if (note) app.notes = note;
    return app;
  }

  addApplicationNote(jobId, note) {
    const app = this.getOrCreateApplication(jobId);
    app.updatedAt = new Date().toISOString();
    app.events.push({ at: app.updatedAt, type: 'note', note });
    return app;
  }

  addArtifact(jobId, artifact) {
    const app = this.getOrCreateApplication(jobId);
    app.artifacts.push({ at: new Date().toISOString(), ...artifact });
    app.updatedAt = new Date().toISOString();
    return app;
  }

  jobStatus(jobId) {
    return this.db.applications[jobId]?.status ?? this.db.jobs[jobId]?.status ?? 'saved';
  }
}

export async function openStore(dir) {
  const store = new Store(dir);
  await store.init();
  return store;
}

export function homedir() { return os.homedir(); }
