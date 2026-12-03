// Greenhouse Job Board API (official, public, read-only).
// GET https://boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true
// GET .../jobs/{id}?questions=true
import { normalizeJob, inferRemote } from '../normalize.js';
import { htmlToText } from '../../util.js';

export const name = 'greenhouse';
export const attribution = 'Greenhouse Job Board API (public). Link back to the original posting URL.';

export async function fetchJobs({ token, http, withQuestions = true, jobFilter = null }) {
  const base = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}`;
  const list = await http.get(`${base}/jobs?content=true`);
  const jobs = list.json?.jobs ?? []; const out = [];
  for (const j of jobs) {
    const title = j.title || ''; const department = (j.departments || []).map((x) => x.name).filter(Boolean).join(', ');
    if (jobFilter && !jobFilter({ title, department, team: '' })) continue;
    let applicationQuestions = [];
    if (withQuestions) { try { const d = await http.get(`${base}/jobs/${j.id}?questions=true`); applicationQuestions = normalizeGreenhouseQuestions(d.json); } catch {} }
    out.push(normalizeJob({
      sourceId: String(j.id), canonicalUrl: j.absolute_url, applyUrl: j.absolute_url, company: j.company_name || token,
      title, location: j.location?.name || '', remote: inferRemote(j.location?.name, '', null),
      description: htmlToText(j.content || ''), department, team: '', employmentType: '',
      postedAt: j.first_published || null, updatedAt: j.updated_at || null, applicationQuestions, attribution,
    }, name));
  }
  return out;
}

export function normalizeGreenhouseQuestions(jobJson) {
  if (!jobJson || typeof jobJson !== 'object') return [];
  const out = [];
  const push = (q, section) => {
    const fields = (q.fields || []).map((f) => ({ name: f.name, type: f.type, required: !!q.required, values: (f.values || []).map((v) => ({ label: v.label ?? String(v.value ?? ''), value: v.value ?? v.label ?? '' })) }));
    out.push({ label: (q.label || '').replace(/\s+/g, ' ').trim(), description: htmlToText(q.description || ''), required: !!q.required, fields, section });
  };
  for (const q of jobJson.questions || []) push(q, 'application');
  for (const q of jobJson.location_questions || []) push(q, 'location');
  for (const q of jobJson.demographic_questions || []) push(q, 'demographic');
  return out.filter((q) => q.label);
}
