// Pick relevant verified facts for grounding drafts. Deterministic keyword
// overlap; output is verbatim profile text. Nothing invented.
import { keywords, tokenize } from '../util.js';

const STOP = new Set(['the','and','for','with','that','this','you','your','our','are','will','have','has','from','not','but','all','can','who','job','role','team','work','working','years','experience','ability','strong','must','using','use','used','we','is','it','in','of','to','a','an','as','at','or','be','on','by','i','my']);

export function collectFacts(profile) {
  const facts = [];
  if (profile.headline) facts.push(profile.headline);
  for (const s of profile.summary || []) facts.push(s);
  for (const f of profile.facts || []) facts.push(f);
  for (const e of profile.experience || []) {
    const title = e.title || e.role || '';
    const line = [title, e.company, e.dates, e.details].filter(Boolean).join(' — ');
    if (line.trim()) facts.push(line);
    if (e.details) facts.push(e.details);
  }
  for (const [k, v] of Object.entries(profile.expertise || {})) {
    if (Array.isArray(v) && v.length) facts.push(`${k}: ${v.join(', ')}`);
  }
  return [...new Set(facts.map((f) => String(f).trim()).filter(Boolean))];
}

/** Rank profile facts by overlap with the job; returns top `max`. */
export function pickRelevantFacts(job, profile, { max = 4 } = {}) {
  const facts = collectFacts(profile);
  if (!facts.length) return [];
  const jobText = `${job.title || ''} ${job.company || ''} ${job.description || ''}`.toLowerCase();
  const jobWords = new Set(tokenize(jobText).filter((w) => w.length > 2 && !STOP.has(w)));

  const scored = facts.map((fact) => {
    const words = tokenize(fact).filter((w) => w.length > 2 && !STOP.has(w));
    let score = 0;
    for (const w of words) {
      if (jobWords.has(w)) score += 1;
      // light stemming
      const stem = w.replace(/(ing|ed|s|tion|ment)$/i, '');
      if (stem.length >= 4) {
        for (const jw of jobWords) if (jw.startsWith(stem)) { score += 0.5; break; }
      }
    }
    return { fact, score };
  });

  const ranked = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  return (ranked.length ? ranked : scored).slice(0, max).map((s) => s.fact);
}

export { keywords };
