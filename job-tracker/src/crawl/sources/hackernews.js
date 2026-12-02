// Hacker News "Who is hiring?" — official public Algolia search API.
// https://hn.algolia.com/api/v1 — freeform comments, parsed conservatively.
// The original comment text is always preserved; nothing is invented.
import { normalizeJob } from '../normalize.js';
import { htmlToText } from '../../util.js';

export const name = 'hackernews';
export const attribution = 'Hacker News "Who is hiring" thread (hn.algolia.com). Link back to the comment.';

const ALGOLIA = 'https://hn.algolia.com/api/v1';

export async function fetchJobs({ http, jobFilter = null }) {
  // 1. find latest "Ask HN: Who is hiring?" story
  const storyRes = await http.get(`${ALGOLIA}/search?tags=story,author_whoishiring&query=${encodeURIComponent('Who is hiring')}`);
  const hits = storyRes.json?.hits || [];
  const story = hits.find((h) => /who is hiring/i.test(h.title || '')) || hits[0];
  if (!story) return [];

  // 2. fetch all top-level comments
  const itemRes = await http.get(`${ALGOLIA}/items/${story.objectID}`);
  const comments = (itemRes.json?.children || []).filter((c) => c && !c.deleted && !c.dead && c.text);

  const out = [];
  for (const c of comments) {
    const text = htmlToText(c.text);
    if (!text) continue;
    const parsed = parseHnHiringComment(text);

    // Role matching works best on the header line; also scan whole comment.
    const titleForMatch = parsed.role || text.slice(0, 200);
    if (jobFilter && !jobFilter({ title: titleForMatch, department: '', team: '' })) {
      // second chance: some roles are mentioned deeper in freeform text
      if (!jobFilter({ title: text.slice(0, 400), department: '', team: '' })) continue;
    }

    out.push(normalizeJob({
      sourceId: `hn-${c.id}`,
      canonicalUrl: `https://news.ycombinator.com/item?id=${c.id}`,
      applyUrl: parsed.applyUrl || `https://news.ycombinator.com/item?id=${c.id}`,
      company: parsed.company || '(unknown — see comment)',
      title: parsed.role || titleForMatch.slice(0, 120),
      location: parsed.location || '',
      remote: /\bremote\b/i.test(text) ? true : null,
      description: text,
      department: '',
      team: '',
      employmentType: '',
      postedAt: c.created_at || null,
      updatedAt: null,
      attribution: `${attribution} Thread: https://news.ycombinator.com/item?id=${story.objectID}`,
    }, name));
  }
  return out;
}

/**
 * Conservative parse of the classic "Company | Role | Location | REMOTE | ..." first line.
 * Unknowns stay empty. `confidence` reflects how much structure was found.
 */
export function parseHnHiringComment(text) {
  const firstLine = text.split('\n').map((s) => s.trim()).find(Boolean) || '';
  const parts = firstLine.split(/\s*[|]\s*/).map((s) => s.trim()).filter(Boolean);
  const urlMatch = text.match(/https?:\/\/[^\s)"']+/);

  let company = '', role = '', location = '';
  let confidence = 'low';
  if (parts.length >= 2) {
    company = parts[0];
    role = parts.slice(1).find((p) => !isLocationish(p) && !isFlag(p)) || parts[1];
    location = parts.slice(1).find((p) => isLocationish(p)) || '';
    confidence = parts.length >= 3 ? 'medium' : 'low';
  } else {
    company = parts[0] || '';
  }

  return {
    company,
    role,
    location,
    applyUrl: urlMatch ? urlMatch[0] : '',
    confidence,
    original: firstLine,
  };
}

function isFlag(p) {
  return /^(remote|onsite|on-site|hybrid|full.?time|part.?time|contract|intern|visa|no visa|will sponsor|salary.*)$/i.test(p);
}
function isLocationish(p) {
  return /^(remote|anywhere|worldwide|[A-Z][a-z]+(, ?[A-Z]{2})?|.*\b(remote|onsite|on-site|hybrid)\b.*)$/.test(p) && !/manager|engineer|director/i.test(p);
}
