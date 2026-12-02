// Generic RSS 2.0 / Atom feed reader. Zero dependencies.
// Used for We Work Remotely, user-added feeds, company career feeds, etc.
import { normalizeJob, inferRemote } from '../normalize.js';
import { htmlToText, decodeEntities } from '../../util.js';

export const name = 'rss';

/** Minimal XML parser sufficient for well-formed RSS <item> / Atom <entry>. */
export function parseFeed(xml) {
  const items = [];
  const s = String(xml ?? '');
  for (const m of s.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) items.push(readFields(m[1], false));
  for (const m of s.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)) items.push(readFields(m[1], true));
  return items;
}

function readFields(body, atom) {
  const get = (tag) => {
    const m = body.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
    return m ? stripCdata(m[1]).trim() : '';
  };
  const getAll = (tag) => {
    const out = [];
    for (const m of body.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'gi'))) out.push(stripCdata(m[1]).trim());
    return out;
  };

  let link = '';
  if (atom) {
    const linkTag = body.match(/<link\b[^>]*href="([^"]+)"[^>]*>/i);
    link = linkTag ? decodeEntities(linkTag[1]) : get('link');
  } else {
    link = get('link') || get('guid');
  }

  const content = get('content:encoded') || get('content') || get('description') || get('summary') || '';
  const pubDate = get('pubDate') || get('published') || get('dc:date') || get('updated') || '';

  return {
    title: htmlToText(get('title')),
    link: link.trim(),
    description: htmlToText(content),
    categories: getAll('category'),
    pubDate: pubDate ? safeIso(pubDate) : null,
    author: get('author') || get('dc:creator') || '',
  };
}

function stripCdata(s) { return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'); }
function safeIso(s) { const t = Date.parse(s); return Number.isNaN(t) ? null : new Date(t).toISOString(); }

export async function fetchJobs({ url, http, sourceName = name, companyHint = '', jobFilter = null, attribution = null }) {
  const res = await http.get(url);
  const items = parseFeed(res.text);
  const out = [];
  for (const item of items) {
    const title = item.title || '';
    if (jobFilter && !jobFilter({ title, department: item.categories.join(' '), team: '' })) continue;
    out.push(normalizeJob({
      sourceId: item.link || title,
      canonicalUrl: item.link,
      applyUrl: item.link,
      company: companyHint || item.author || '(unknown)',
      title,
      location: '',
      remote: inferRemote(`${title} ${item.description.slice(0, 400)}`, '', null),
      description: item.description,
      department: item.categories.join(', '),
      employmentType: '',
      postedAt: item.pubDate,
      updatedAt: null,
      attribution: attribution || `RSS feed ${url}`,
    }, sourceName));
  }
  return out;
}
