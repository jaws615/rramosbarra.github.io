// Lever Postings API (official, public, read-only).
// https://github.com/lever/postings-api  GET https://api.lever.co/v0/postings/{site}?mode=json
import { normalizeJob, inferRemote } from '../normalize.js';
import { htmlToText } from '../../util.js';

export const name = 'lever';
export const attribution = 'Lever Postings API (public). Link back to the original posting URL.';

export async function fetchJobs({ token, http, jobFilter = null }) {
  const res = await http.get(`https://api.lever.co/v0/postings/${encodeURIComponent(token)}?mode=json`);
  const jobs = Array.isArray(res.json) ? res.json : [];
  const out = [];

  for (const j of jobs) {
    const title = j.text || '';
    const department = j.categories?.team || j.categories?.department || '';
    if (jobFilter && !jobFilter({ title, department, team: j.categories?.team || '' })) continue;

    const location = j.categories?.location || (j.workplaceType === 'remote' ? 'Remote' : '') || '';
    const description = [
      j.descriptionPlain || htmlToText(j.description || ''),
      ...(j.lists || []).map((l) => `${l.text || ''}\n${htmlToText(l.content || '')}`),
      j.additionalPlain || htmlToText(j.additional || ''),
    ].filter(Boolean).join('\n\n');

    out.push(normalizeJob({
      sourceId: j.id,
      canonicalUrl: j.hostedUrl,
      applyUrl: j.applyUrl || j.hostedUrl,
      company: token,
      title,
      location,
      remote: inferRemote(location, j.workplaceType, j.workplaceType === 'remote' ? true : (j.workplaceType === 'on-site' ? false : null)),
      workplaceType: j.workplaceType || '',
      description,
      department: j.categories?.department || '',
      team: j.categories?.team || '',
      employmentType: j.categories?.commitment || '',
      postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : null,
      updatedAt: null,
      attribution,
    }, name));
  }
  return out;
}
