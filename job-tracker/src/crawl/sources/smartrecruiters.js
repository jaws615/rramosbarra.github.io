// SmartRecruiters public Posting API (read-only, no key for public postings).
//   GET https://api.smartrecruiters.com/v1/companies/{companyIdentifier}/postings
//   GET https://api.smartrecruiters.com/v1/companies/{companyIdentifier}/postings/{postingId}
import { normalizeJob, inferRemote } from '../normalize.js';
import { htmlToText } from '../../util.js';

export const name = 'smartrecruiters';
export const attribution = 'SmartRecruiters Posting API (public). Link back to the original posting URL.';

export async function fetchJobs({ token, http, jobFilter = null }) {
  const base = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(token)}`;
  const out = [];
  let offset = 0;
  const limit = 100;

  for (;;) {
    const res = await http.get(`${base}/postings?limit=${limit}&offset=${offset}`);
    const content = res.json?.content ?? [];
    const total = res.json?.totalFound ?? content.length;

    for (const p of content) {
      const title = p.name || '';
      const department = p.department?.label || '';
      if (jobFilter && !jobFilter({ title, department, team: p.team?.label || '' })) continue;

      let description = '';
      try {
        const detail = await http.get(`${base}/postings/${encodeURIComponent(p.id)}`);
        const sections = detail.json?.jobAd?.sections || {};
        description = [
          sections.companyDescription?.text,
          sections.jobDescription?.text,
          sections.qualifications?.text,
          sections.additionalInformation?.text,
        ].filter(Boolean).map(htmlToText).join('\n\n');
      } catch { /* detail best-effort */ }

      const location = p.location
        ? [p.location.city, p.location.region, p.location.country].filter(Boolean).join(', ')
        : '';

      out.push(normalizeJob({
        sourceId: String(p.id),
        canonicalUrl: `https://jobs.smartrecruiters.com/${encodeURIComponent(token)}/${p.id}`,
        applyUrl: p.applyUrl || `https://jobs.smartrecruiters.com/${encodeURIComponent(token)}/${p.id}`,
        company: p.company?.name || token,
        title,
        location,
        remote: inferRemote(location, '', p.location?.remote ?? null),
        description,
        department,
        team: p.team?.label || '',
        employmentType: p.typeOfEmployment?.label || '',
        postedAt: p.releasedDate || null,
        updatedAt: null,
        attribution,
      }, name));
    }

    offset += content.length;
    if (content.length === 0 || offset >= total || offset >= 500) break;
  }
  return out;
}
