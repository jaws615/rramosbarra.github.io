// We Work Remotely public RSS feeds. Titles are "Company: Role".
import { parseFeed } from './rss.js';
import { normalizeJob } from '../normalize.js';

export const name = 'weworkremotely';
export const attribution = 'We Work Remotely RSS. Link back to the original posting.';

const FEEDS = ['https://weworkremotely.com/categories/remote-engineering-jobs.rss', 'https://weworkremotely.com/categories/remote-devops-sysadmin-jobs.rss'];

export async function fetchJobs({ http, jobFilter = null }) {
  const out = [];
  for (const url of FEEDS) {
    let items = []; try { items = parseFeed((await http.get(url)).text); } catch { continue; }
    for (const item of items) {
      const m = (item.title || '').match(/^([^:]+):\s*(.+)$/);
      const company = m ? m[1].trim() : ''; const title = m ? m[2].trim() : (item.title || '');
      if (jobFilter && !jobFilter({ title, department: item.categories.join(' '), team: '' })) continue;
      out.push(normalizeJob({
        sourceId: item.link || item.title, canonicalUrl: item.link, applyUrl: item.link, company: company || '(unknown)', title, location: '',
        remote: true, description: item.description, department: item.categories.join(', '), employmentType: '', postedAt: item.pubDate, updatedAt: null, attribution,
      }, name));
    }
  }
  const seen = new Set();
  return out.filter((j) => { const k = `${j.sourceId}|${j.title}`; if (seen.has(k)) return false; seen.add(k); return true; });
}
