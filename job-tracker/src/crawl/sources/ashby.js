// Ashby Job Postings API (official, public, read-only).
// https://developers.ashbyhq.com/docs/public-job-posting-api
//   GET https://api.ashbyhq.com/posting-api/job-board/{name}?includeCompensation=true
import { normalizeJob, inferRemote } from '../normalize.js';
import { htmlToText } from '../../util.js';

export const name = 'ashby';
export const attribution = 'Ashby Job Board API (public). Link back to the original posting URL.';

export async function fetchJobs({ token, http, jobFilter = null }) {
  const res = await http.get(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(token)}?includeCompensation=true`);
  const jobs = res.json?.jobs ?? [];
  const out = [];

  for (const j of jobs) {
    if (j.isListed === false) continue;
    const title = j.title || '';
    const department = j.department || '';
    if (jobFilter && !jobFilter({ title, department, team: j.team || '' })) continue;

    const location = j.location || '';
    const secondary = (j.secondaryLocations || []).map((s) => s.location).filter(Boolean).join('; ');
    const salary = normalizeAshbyCompensation(j.compensation);

    out.push(normalizeJob({
      sourceId: j.id,
      canonicalUrl: j.jobUrl || j.applyUrl,
      applyUrl: j.applyUrl || j.jobUrl,
      company: token,
      title,
      location: secondary ? `${location}; ${secondary}` : location,
      remote: inferRemote(location, j.workplaceType, j.isRemote ?? null),
      workplaceType: j.workplaceType || '',
      description: j.descriptionPlain || htmlToText(j.descriptionHtml || ''),
      department,
      team: j.team || '',
      employmentType: j.employmentType || '',
      postedAt: j.publishedAt || null,
      updatedAt: null,
      salary,
      attribution,
    }, name));
  }
  return out;
}

function normalizeAshbyCompensation(c) {
  if (!c) return null;
  const tiers = c.compensationTiers || [];
  if (!tiers.length) return null;
  const t = tiers[0];
  return {
    min: t.minValue ?? null,
    max: t.maxValue ?? null,
    currency: t.currencyCode || null,
    period: (t.interval || '').replace('1 ', '') || null,
    raw: t.title || null,
  };
}
