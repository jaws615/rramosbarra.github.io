// Normalize every source into one Job shape. Nothing is invented: unknown fields
// stay null/empty; `match` records why a job was kept.
import { htmlToText, stableId, sha1 } from '../util.js';
import { matchRole } from '../roles.js';

/**
 * @typedef {Object} Job
 * @property {string} id
 * @property {string} source
 * @property {string} sourceId
 * @property {string} canonicalUrl
 * @property {string} applyUrl
 * @property {string} company
 * @property {string} title
 * @property {string} location
 * @property {boolean|null} remote
 * @property {string} workplaceType
 * @property {string} description
 * @property {string} department
 * @property {string} team
 * @property {string} employmentType
 * @property {Object|null} salary
 * @property {string|null} postedAt
 * @property {string|null} updatedAt
 * @property {string} capturedAt
 * @property {string} firstSeenAt
 * @property {string} contentHash
 * @property {Object} match
 * @property {string} status
 * @property {string} notes
 * @property {Array} events
 * @property {Array} applicationQuestions  // extracted when source provides them
 */

export function normalizeJob(raw, source) {
  const title = clean(raw.title);
  const company = clean(raw.company);
  const canonicalUrl = canonicalizeUrl(raw.canonicalUrl || raw.applyUrl || '');
  const applyUrl = raw.applyUrl || canonicalUrl;
  const description = htmlToText(raw.description ?? '');
  const sourceId = String(raw.sourceId ?? '');
  const id = stableId(source, sourceId || canonicalUrl || `${company}|${title}`);

  const job = {
    id,
    source,
    sourceId,
    canonicalUrl,
    applyUrl,
    company,
    title,
    location: clean(raw.location),
    remote: raw.remote ?? null,
    workplaceType: raw.workplaceType ?? '',
    description,
    department: clean(raw.department),
    team: clean(raw.team),
    employmentType: clean(raw.employmentType),
    salary: raw.salary ?? null,
    postedAt: raw.postedAt ?? null,
    updatedAt: raw.updatedAt ?? null,
    capturedAt: new Date().toISOString(),
    firstSeenAt: new Date().toISOString(),
    contentHash: sha1(`${title}|${company}|${description}`).slice(0, 16),
    match: { match: false, kind: null, score: 0, reasons: [] },
    status: 'saved',
    notes: '',
    events: [],
    applicationQuestions: Array.isArray(raw.applicationQuestions) ? raw.applicationQuestions : [],
    // Source attribution (some sources REQUIRE linking back; see README).
    attribution: raw.attribution ?? null,
  };

  return job;
}

export function applyRoleMatching(job, roleConfig = {}) {
  const m = matchRole(job.title, { department: job.department, team: job.team, config: roleConfig });
  job.match = m;
  return m.match;
}

/** Strip tracking params; lowercase scheme+host; remove trailing slash. */
export function canonicalizeUrl(url) {
  if (!url) return '';
  try {
    const u = new URL(url);
    u.hash = '';
    const drop = [
      'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
      'gh_src', 'lever-source', 'lever-origin', 'source', 'ref', 'referrer',
      'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'trk', 'trackingId',
    ];
    for (const p of drop) u.searchParams.delete(p);
    u.protocol = u.protocol.toLowerCase();
    u.hostname = u.hostname.toLowerCase();
    let out = u.toString();
    if (out.endsWith('/')) out = out.slice(0, -1);
    return out;
  } catch {
    return String(url).trim();
  }
}

/** Cross-source duplicate key: same company + title + location. */
export function duplicateKey(job) {
  const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return `${norm(job.company)}|${norm(job.title)}|${norm(job.location)}`;
}

function clean(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

/** Guess remote-ness from location/workplace strings without overclaiming. */
export function inferRemote(location, workplaceType, explicit) {
  if (typeof explicit === 'boolean') return explicit;
  const s = `${location ?? ''} ${workplaceType ?? ''}`.toLowerCase();
  if (/\bremote\b|work from home|wfh|distributed|anywhere/.test(s)) return true;
  if (/\bon.?site\b|\bin.?office\b|\bhybrid\b/.test(s)) return false;
  return null;
}
