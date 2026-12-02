// We Work Remotely public RSS feeds (read-only).
// https://weworkremotely.com/remote-jobs.rss + category feeds.
// WWR titles are "Company: Role" — split conservatively BEFORE role matching.
import { fetchJobs as fetchRss } from './rss.js';

export const name = 'weworkremotely';
export const attribution = 'We Work Remotely RSS. Link back to the original posting.';

const FEEDS = [
  'https://weworkremotely.com/categories/remote-engineering-jobs.rss',
  'https://weworkremotely.com/categories/remote-devops-sysadmin-jobs.rss',
];

export async function fetchJobs({ http, jobFilter = null }) {
  const out = [];
  for (const url of FEEDS) {
    let jobs = [];
    try {
      jobs = await fetchRss({ url, http, sourceName: name, attribution });
    } catch { continue; }

    for (const j of jobs) {
      const idx = j.title.indexOf(':');
      if (idx > 0) {
        j.company = j.title.slice(0, idx).trim();
        j.title = j.title.slice(idx + 1).trim();
      }
      j.remote = true;
      j.source = name;
      if (jobFilter && !jobFilter({ title: j.title, department: j.department || '', team: '' })) continue;
      out.push(j);
    }
  }
  // de-dup identical items across feeds
  const seen = new Set();
  return out.filter((j) => {
    const k = `${j.sourceId}|${j.title}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
