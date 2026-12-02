// Minimal robots.txt support. Honors Disallow/Allow for our UA token and '*',
// longest-match wins, Allow beats Disallow on tie. Crawl-delay parsed.
// Fail-open when robots.txt can't be fetched; never fail-open on explicit Disallow.

const cache = new Map(); // origin -> parsed rules

export async function robotsAllows(url, { userAgent = '*', fetchText, timeoutMs = 8000, fetchImpl = fetch } = {}) {
  let origin, path;
  try { const u = new URL(url); origin = u.origin; path = u.pathname + u.search; }
  catch { return true; }

  let rules = cache.get(origin);
  if (!rules) {
    let text = '';
    try {
      if (fetchText) {
        text = await fetchText(`${origin}/robots.txt`);
      } else {
        const controller = new AbortController();
        const t = setTimeout(() => controller.abort(), timeoutMs);
        const res = await fetchImpl(`${origin}/robots.txt`, { signal: controller.signal, headers: { 'User-Agent': userAgent } });
        clearTimeout(t);
        if (res.ok) text = await res.text();
      }
    } catch { text = ''; }
    rules = parseRobots(text);
    cache.set(origin, rules);
  }
  return pathAllowed(rules, userAgent, path);
}

export function parseRobots(text) {
  const groups = [];
  let current = null;
  let lastWasAgent = false;
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === 'user-agent') {
      if (!lastWasAgent || !current) { current = { agents: [], rules: [], crawlDelay: null }; groups.push(current); }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (current) {
      lastWasAgent = false;
      if (key === 'disallow') current.rules.push({ type: 'disallow', path: value });
      else if (key === 'allow') current.rules.push({ type: 'allow', path: value });
      else if (key === 'crawl-delay') { const n = Number(value); if (!Number.isNaN(n)) current.crawlDelay = n; }
    }
  }
  return { groups };
}

export function pathAllowed(rules, userAgent, path) {
  const ua = (userAgent || '*').toLowerCase();
  let best = null; // most specific matching agent group
  for (const g of rules.groups || []) {
    for (const agent of g.agents) {
      if (agent === '*' || ua.includes(agent)) {
        const specificity = agent === '*' ? 0 : agent.length;
        if (!best || specificity > best.specificity) best = { group: g, specificity };
      }
    }
  }
  if (!best) return true;

  let winner = null;
  for (const rule of best.group.rules) {
    if (rule.path === '') continue; // empty Disallow = allow all
    if (!ruleMatch(rule.path, path)) continue;
    const len = rule.path.replace(/\*$/, '').length;
    if (!winner || len > winner.len || (len === winner.len && rule.type === 'allow')) winner = { type: rule.type, len };
  }
  return !winner || winner.type === 'allow';
}

function ruleMatch(pattern, path) {
  if (!pattern.includes('*') && !pattern.includes('$')) return path.startsWith(pattern);
  // robots wildcards: * matches any run, $ anchors end. Escape everything else.
  let re = '';
  for (const ch of pattern) {
    if (ch === '*') re += '.*';
    else if (ch === '$') re += '$';
    else re += ch.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  }
  try { return new RegExp('^' + re).test(path); } catch { return path.startsWith(pattern); }
}

export function clearRobotsCache() { cache.clear(); }
