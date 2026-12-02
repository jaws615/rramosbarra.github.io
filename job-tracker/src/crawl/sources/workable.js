// Workable public job-board widget API (read-only, no key for published jobs).
//   GET https://apply.workable.com/api/v1/widget/accounts/{subdomain}
import { normalizeJob, inferRemote } from '../normalize.js';
import { htmlToText } from '../../util.js';

export const name = 'workable';
export const attribution = 'Workable public job-board API. Link back to the original posting URL.';

export async function fetchJobs({ token, http, jobFilter = null }) {
  const res = await http.get(`https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(token)}`);
  const jobs = res.json?.jobs ?? [];
  const out = [];

  for (const j of jobs) {
    const title = j.title || '';
    const department = j.department || '';
    if (jobFilter && !jobFilter({ title, department, team: '' })) continue;

    const location = j.location
      ? [j.location.city, j.location.region, j.location.country].filter(Boolean).join(', ')
      : (j.location?.location || '');

    out.push(normalizeJob({
      sourceId: String(j.shortcode || j.id || j.url),
      canonicalUrl: j.url || j.application_url || j.shortlink,
      applyUrl: j.application_url || j.url,
      company: res.json?.name || token,
      title,
      location,
      remote: inferRemote(location, j.remote ? 'remote' : '', j.remote ?? null),
      workplaceType: j.remote ? 'remote' : '',
      description: htmlToText(j.description || '') + '\n\n' + htmlToText(j.requirements || ''),
      department,
      team: '',
      employmentType: j.employment_type || '',
      postedAt: j.published_on || j.created_at || null,
      updatedAt: null,
      attribution,
    }, name));
  }
  return out;
}
