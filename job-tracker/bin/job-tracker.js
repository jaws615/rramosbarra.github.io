#!/usr/bin/env node
// job-tracker CLI. Zero dependencies. Node >= 20.
//
//   node bin/job-tracker.js <command> [args]
//   profile [--seed <path>]            show/apply profile seeding
//   sources                            list configured sources
//   add-company <ats> <token> [name]   ats: greenhouse|lever|ashby|smartrecruiters|workable
//   remove-company <ats> <token>
//   add-feed <name> <url>              add RSS/Atom feed
//   crawl [--only <source>] [--dry-run]
//   list [--status X] [--query Q] [--limit N]
//   show <jobId>
//   kit <jobId> [--out dir] [--drafter template|opencode]
//   status <jobId> <status> [note]     statuses: see `statuses`
//   note <jobId> <text>
//   statuses
//   serve [--port N]                   local web UI on 127.0.0.1
//   export [file]
//
// Safety: nothing is ever submitted; drafts are reviewed by you.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore, APPLICATION_STATUSES, defaultDataDir } from '../src/store.js';
import { loadProfile, profileGaps } from '../src/profile.js';
import { runCrawl, ATS_SOURCES } from '../src/crawl/index.js';
import { buildKit, kitDirName } from '../src/apply/kit.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, '..');

async function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0] || 'help';
  const args = argv.slice(1);

  const dataDir = process.env.JOB_TRACKER_HOME || path.join(APP_ROOT, 'data');
  const store = await openStore(dataDir);

  // seed profile from the sibling portfolio's reviewed facts if present (read-only)
  const seedPath = findSeedPath();
  if (!store.db.profile) {
    await loadProfile(store, { seedFrom: seedPath });
  }

  switch (cmd) {
    case 'help': case '--help': case '-h': return help();
    case 'statuses': return print(APPLICATION_STATUSES);
    case 'profile': return cmdProfile(store, args, seedPath);
    case 'sources': return cmdSources(store);
    case 'add-company': return cmdAddCompany(store, args);
    case 'remove-company': return cmdRemoveCompany(store, args);
    case 'add-feed': return cmdAddFeed(store, args);
    case 'crawl': return cmdCrawl(store, args);
    case 'list': return cmdList(store, args);
    case 'show': return cmdShow(store, args);
    case 'kit': case 'apply': return cmdKit(store, args);
    case 'status': return cmdStatus(store, args);
    case 'note': return cmdNote(store, args);
    case 'serve': return cmdServe(store, args);
    case 'export': return cmdExport(store, args);
    default:
      console.error(`unknown command: ${cmd}\n`);
      return help(1);
  }
}

function findSeedPath() {
  // repo layout: ../worker/src/resume-facts.js relative to app root
  const candidates = [
    path.resolve(APP_ROOT, '..', 'worker', 'src', 'resume-facts.js'),
    path.resolve(APP_ROOT, 'resume-facts.js'),
  ];
  return candidates.find((p) => { try { requireFs(p); return true; } catch { return false; } }) || null;
}
import { existsSync } from 'node:fs';
function requireFs(p) { if (!existsSync(p)) throw new Error('nope'); }

function help(code = 0) {
  console.log(`job-tracker — track applications; crawl public job boards; draft grounded materials; prefill (you submit)

Commands:
  crawl [--only src] [--dry-run]      fetch public APIs/feeds, match engineering-manager/director roles
  list [--status s] [--query q]       list matched jobs
  show <jobId>
  kit <jobId> [--out dir]             build application kit + browser-prefill bookmarklet
  status <jobId> <status> [note]      statuses: ${APPLICATION_STATUSES.join('|')}
  note <jobId> <text>
  profile [--seed path]               show profile / seed from reviewed facts module
  sources                             list configured sources
  add-company <ats> <token> [name]    ats: ${Object.keys(ATS_SOURCES).join('|')}
  add-feed <name> <url>               add RSS/Atom feed
  serve [--port N]                    local web UI (127.0.0.1)
  export [file]

Data dir: ${defaultDataDir()}  (override with JOB_TRACKER_HOME)
Drafting: template (default) or opencode (JOB_TRACKER_DRAFTER=opencode + OPENCODE_BASE_URL)
Nothing is ever auto-submitted. Respect each board's Terms of Service.`);
  process.exitCode = code;
}

// ---------- commands ----------

async function cmdProfile(store, args, seedPath) {
  if (args.includes('--seed')) {
    const p = args[args.indexOf('--seed') + 1] || seedPath;
    const { seedFactsFromModule } = await import('../src/profile.js');
    const seeded = await seedFactsFromModule(p);
    // merge: don't clobber user-entered personal fields
    const cur = store.db.profile || {};
    store.db.profile = { ...seeded, ...pickPersonal(cur), screening: { ...(seeded.screening || {}), ...(cur.screening || {}) }, customAnswers: cur.customAnswers || {} };
    await store.save();
    print(`seeded profile from ${p}`);
  }
  const profile = store.db.profile;
  print(JSON.stringify(profile, null, 2));
  print(`\nprofile gaps: ${JSON.stringify(profileGaps(profile))}`);
  print(`\nedit ${path.join(store.dir, 'db.json')} -> profile, or drop a JSON at ${path.join(store.dir, 'profile.json')}`);
}

function pickPersonal(cur) {
  const keys = ['fullName', 'firstName', 'lastName', 'preferredName', 'pronouns', 'email', 'phone', 'location', 'timezone', 'links', 'resumePath', 'coverLetterPath', 'extraAttachments', 'customAnswers'];
  const out = {};
  for (const k of keys) if (cur[k] != null && cur[k] !== '' && JSON.stringify(cur[k]) !== '{}') out[k] = cur[k];
  return out;
}

async function cmdSources(store) {
  print(JSON.stringify({ sources: store.db.sources, crawlState: store.db.crawlState }, null, 2));
}

async function cmdAddCompany(store, args) {
  const [ats, token, name] = args;
  if (!ats || !token) throw new Error('usage: add-company <ats> <token> [name]');
  if (!ATS_SOURCES[ats]) throw new Error(`unknown ats "${ats}". known: ${Object.keys(ATS_SOURCES).join(', ')}`);
  store.db.sources.companies ??= [];
  store.db.sources.companies = store.db.sources.companies.filter((c) => !(c.ats === ats && c.token === token));
  store.db.sources.companies.push({ ats, token, name: name || token, addedAt: new Date().toISOString() });
  await store.save();
  print(`added ${ats}:${token}. Run crawl to fetch. (Make sure crawling this company's public board is permitted.)`);
}

async function cmdRemoveCompany(store, args) {
  const [ats, token] = args;
  store.db.sources.companies = (store.db.sources.companies || []).filter((c) => !(c.ats === ats && c.token === token));
  await store.save();
  print(`removed ${ats}:${token}`);
}

async function cmdAddFeed(store, args) {
  const [name, url] = args;
  if (!name || !url) throw new Error('usage: add-feed <name> <url>');
  store.db.sources.rssFeeds ??= [];
  store.db.sources.rssFeeds = store.db.sources.rssFeeds.filter((f) => f.url !== url);
  store.db.sources.rssFeeds.push({ name, url, addedAt: new Date().toISOString() });
  await store.save();
  print(`added feed ${name} ${url}`);
}

async function cmdCrawl(store, args) {
  const only = flagValue(args, '--only');
  const dryRun = args.includes('--dry-run');
  const summary = await runCrawl(store, { only, dryRun, log: (m) => console.error(m) });
  print(JSON.stringify({ summary, dryRun }, null, 2));
}

async function cmdList(store, args) {
  const status = flagValue(args, '--status');
  const query = flagValue(args, '--query');
  const limit = Number(flagValue(args, '--limit') || 100);
  const jobs = store.listJobs({ status, query }).slice(0, limit);
  if (args.includes('--json')) return print(JSON.stringify(jobs, null, 2));
  for (const j of jobs) {
    const app = store.applicationFor(j.id);
    const st = app?.status ?? 'saved';
    print(`${j.id}  [${st}]  ${j.title} — ${j.company}  (${j.location || 'loc?'})  ${j.applyUrl}`);
  }
  print(`\n${jobs.length} job(s)`);
}

async function cmdShow(store, args) {
  const job = store.getJob(args[0]);
  if (!job) throw new Error(`no job ${args[0]}`);
  print(JSON.stringify({ job, application: store.applicationFor(job.id) }, null, 2));
}

async function cmdKit(store, args) {
  const id = args[0];
  const job = store.getJob(id);
  if (!job) throw new Error(`no job ${id}`);
  const outDir = flagValue(args, '--out') || path.join(store.dir, 'kits', kitDirName(job));
  const drafterKind = flagValue(args, '--drafter') || store.db.settings?.drafter || 'template';
  const kit = await buildKit(job, store.db.profile, { outDir, drafterConfig: { kind: drafterKind } });

  const app = store.getOrCreateApplication(job.id);
  if (app.status === 'saved' || app.status === 'interested') store.setApplicationStatus(job.id, 'preparing', 'kit generated');
  app.artifacts.push({ at: new Date().toISOString(), type: 'kit', dir: outDir });
  await store.save();

  print(`kit written to ${outDir}`);
  print(`  kit.md                 human-readable`);
  print(`  kit.json               machine-readable`);
  print(`  cover-letter.md        DRAFT (review every claim)`);
  print(`  prefill.js             bookmarklet (paste as bookmark URL; click on application page; REVIEW; YOU submit)`);
  print(`  prefill-bookmarklet.txt  same bookmarklet as plain text`);
  print(`\nprofile gaps: ${kit.profileGaps.join(', ') || 'none'}  | drafter: ${kit.drafter}  | NOTHING auto-submitted`);
}

async function cmdStatus(store, args) {
  const [id, status, ...noteParts] = args;
  if (!id || !status) throw new Error(`usage: status <jobId> <status> [note]; statuses: ${APPLICATION_STATUSES.join('|')}`);
  if (!store.getJob(id)) throw new Error(`no job ${id}`);
  const app = store.setApplicationStatus(id, status, noteParts.join(' '));
  await store.save();
  print(`${id} -> ${app.status}`);
}

async function cmdNote(store, args) {
  const [id, ...text] = args;
  if (!id || !text.length) throw new Error('usage: note <jobId> <text>');
  store.addApplicationNote(id, text.join(' '));
  await store.save();
  print('noted');
}

async function cmdServe(store, args) {
  const port = Number(flagValue(args, '--port') || process.env.PORT || 4173);
  const { serve } = await import('../src/server.js');
  await serve(store, { port });
}

async function cmdExport(store, args) {
  const out = args[0] || path.join(store.dir, `export-${Date.now()}.json`);
  const data = { exportedAt: new Date().toISOString(), ...store.db };
  await fs.writeFile(out, JSON.stringify(data, null, 2), 'utf8');
  print(`exported ${out}`);
}

function flagValue(args, name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
}

function print(s) { process.stdout.write(String(s) + '\n'); }

main().catch((err) => {
  console.error(`error: ${err.message}`);
  process.exitCode = 1;
});
