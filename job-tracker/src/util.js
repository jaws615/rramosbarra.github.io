// Small shared helpers. Zero dependencies.

import { createHash } from 'node:crypto';

export function sha1(text) {
  return createHash('sha1').update(String(text), 'utf8').digest('hex');
}

export function stableId(...parts) {
  return sha1(parts.map((p) => String(p ?? '')).join('|')).slice(0, 16);
}

export function nowIso() {
  return new Date().toISOString();
}

/** Strip HTML tags and decode common entities to readable plain text. */
export function htmlToText(html) {
  if (!html) return '';
  let s = String(html);
  // Drop scripts/styles entirely.
  s = s.replace(/<script\b[\s\S]*?<\/script>/gi, ' ');
  s = s.replace(/<style\b[\s\S]*?<\/style>/gi, ' ');
  // Turn structural breaks into newlines.
  s = s.replace(/<\/(p|div|li|ul|ol|h[1-6]|tr|section|article|header|footer)>/gi, '\n');
  s = s.replace(/<(br|hr)\s*\/?>/gi, '\n');
  s = s.replace(/<li\b[^>]*>/gi, '\n- ');
  // Remove remaining tags.
  s = s.replace(/<[^>]+>/g, ' ');
  s = decodeEntities(s);
  // Normalize whitespace per line, collapse blank runs.
  s = s
    .split('\n')
    .map((line) => line.replace(/[ \t\f\v\u00a0]+/g, ' ').trim())
    .join('\n');
  s = s.replace(/\n{3,}/g, '\n\n');
  return s.trim();
}

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘',
  rdquo: '”', ldquo: '“', copy: '©', reg: '®', trade: '™',
  eacute: 'é', agrave: 'à', uuml: 'ü', ouml: 'ö', auml: 'ä',
};

export function decodeEntities(s) {
  return String(s)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeCodePoint(parseInt(d, 10)))
    .replace(/&([a-z]+);/gi, (m, name) => NAMED_ENTITIES[name.toLowerCase()] ?? m);
}

function safeCodePoint(cp) {
  try {
    return String.fromCodePoint(cp);
  } catch {
    return '';
  }
}

/** Escape a string for safe embedding inside a JS string literal. */
export function jsString(s) {
  return JSON.stringify(String(s))
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** Escape text for HTML output. */
export function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function truncate(s, n) {
  s = String(s ?? '');
  return s.length <= n ? s : s.slice(0, n - 1) + '…';
}

/** Word-tokenize for matching. */
export function tokenize(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9+#./-]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'in', 'is', 'it',
  'of', 'on', 'or', 'that', 'the', 'to', 'we', 'with', 'you', 'your', 'our', 'will',
  'this', 'have', 'has', 'job', 'role', 'team', 'work', 'working', 'company', 'who',
  'i', 'us', 'not', 'all', 'any', 'can', 'if', 'but', 'they', 'their', 'them', 'was',
  'were', 'been', 'being', 'do', 'does', 'did', 'so', 'such', 'than', 'then', 'there',
  'these', 'those', 'what', 'when', 'where', 'which', 'how', 'why', 'about', 'into',
  'over', 'under', 'more', 'most', 'other', 'some', 'no', 'nor', 'only', 'own', 'same',
  'too', 'very', 'just', 'also', 'its', 'his', 'her', 'hers', 'him', 'she', 'he',
]);

export function keywords(s, { max = 40 } = {}) {
  const counts = new Map();
  for (const tok of tokenize(s)) {
    if (tok.length < 3 || STOPWORDS.has(tok)) continue;
    counts.set(tok, (counts.get(tok) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([word, count]) => ({ word, count }));
}

/** Crude but safe slug. */
export function slug(s, n = 60) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, n) || 'untitled';
}
