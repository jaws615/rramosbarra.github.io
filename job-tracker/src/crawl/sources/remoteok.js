// RemoteOK public API (read-only).
// https://remoteok.com/api — NOTE the source's terms: it REQUIRES attribution:
// link back (follow, no nofollow) to the job URL and mention RemoteOK as source.
// We attach attribution to every job; kit output reproduces it.
import { normalizeJob } from '../normalize.js';
import { htmlToText } from '../../util.js';

export const name = 'remoteok';
export const attribution = 'Job data from RemoteOK (https://remoteok.com). Attribution required: link back to the original URL and mention RemoteOK as the source.';

export async function fetchJobs({ http, jobFilter = null }) {
  const res = await http.get('https://remoteok.com/api', { headers: { Accept: 'application/json' } });
  const items = Array.isArray(res.json) ? res.json.slice(1) : []; // first element is legal notice
  const out = [];

  for (const j of items) {
    const title = j.position || j.title || '';
    const company = j.company || '';
    const tags = (j.tags || []).join(' ');
    if (jobFilter && !jobFilter({ title, department: tags, team: '' })) continue;

    out.push(normalizeJob({
      sourceId: String(j.id ?? j.slug ?? j.url),
      canonicalUrl: j.url || j.apply_url,
      applyUrl: j.apply_url || j.url,
      company,
      title,
      location: j.location || 'Remote',
      remote: true,
      description: htmlToText(j.description || '') + (tags ? `\nTags: ${tags}` : ''),
      department: tags,
      employmentType: '',
      salary: (j.salary_min || j.salary_max)
        ? { min: j.salary_min ?? null, max: j.salary_max ?? null, currency: 'USD', period: 'year', raw: null }
        : null,
      postedAt: j.date ? new Date(Number(j.date) * 1000).toISOString() : (j.epoch ? new Date(Number(j.epoch) * 1000).toISOString() : null),
      updatedAt: null,
      attribution,
    }, name));
  }
  return out;
}
