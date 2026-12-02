// Role matching for "engineering manager" and "director" roles.
// Conservative by default: precision over recall. Everything is configurable.

export const DEFAULT_ROLE_CONFIG = {
  // Regex sources (strings) applied case-insensitively to the job title.
  titlePatterns: [
    // ---- Engineering Manager variants ----
    '\\bengineering manager\\b',
    '\\bmanager,?\\s+engineering\\b',
    '\\bmanager of engineering\\b',
    '\\bengineering team manager\\b',
    '\\bsoftware engineering manager\\b',
    '\\bmanager,?\\s+software engineering\\b',
    // "X Manager" / "Manager, X" where X is an engineering discipline
    '\\b(software|development|dev|devops|sre|site reliability|platform|infrastructure|cloud|security|qa|quality|test|testing|data|machine learning|ml|ai|mobile|web|frontend|backend|back-end|front-end|fullstack|full-stack|product engineering|engineering ops|engineering operations|release|build|systems|network|database|dba)\\s+(engineering\\s+)?manager\\b',
    '\\bmanager,?\\s+(software|development|dev|devops|sre|site reliability|platform|infrastructure|cloud|security|qa|quality|test|testing|data|machine learning|ml|ai|mobile|web|frontend|backend|back-end|front-end|fullstack|full-stack|product engineering|engineering ops|engineering operations|release|build|systems|network|database|dba)(\\s+engineering)?\\b',
    '\\bmanager,?\\s+[a-z0-9&/ -]*\\bengineering\\b',
    // ---- Director variants (engineering-flavored) ----
    '\\bdirector,?\\s+(of\\s+)?(software\\s+)?engineering\\b',
    '\\bdirector,?\\s+(of\\s+)?software\\b',
    '\\bdirector,?\\s+(of\\s+)?(development|devops|sre|site reliability|platform|infrastructure|cloud|security|quality|qa|data engineering|machine learning|ml|mobile|web|frontend|backend|back-end|front-end|fullstack|full-stack|systems)\\b',
    '\\b(engineering|software engineering|software|development|devops|sre|site reliability|platform|infrastructure|cloud|security|quality|qa|data engineering|machine learning|ml|mobile|web|frontend|backend|back-end|front-end|fullstack|full-stack|systems)\\s+director\\b',
    '\\bdirector,?\\s+[a-z0-9&/ -]*\\bengineering\\b',
    '\\bsenior director\\b.*\\b(engineering|software|development|platform|infrastructure|devops)\\b',
    '\\b(senior|sr\\.?)\\s+director,?\\s+(of\\s+)?(engineering|software|development|platform|infrastructure|devops)\\b',
  ],
  // Titles containing any of these are never matches (checked first).
  excludePatterns: [
    '\\b(sales|marketing|finance|accounting|revenue|business development|partnerships)\\b',
    '\\b(hr|human resources|people ops|people operations|recruiting|recruiter|talent acquisition|talent)\\b',
    '\\b(legal|counsel|compliance|privacy)\\b',
    '\\b(communications|public relations|\\bpr\\b|brand)\\b',
    '\\bcustomer (success|support|experience)\\b',
    '\\b(product management|product marketing|program management|project management)\\b',
    '\\b(design|designer|ux|ui)\\b',
    '\\b(account executive|account manager|sales manager)\\b',
    '\\bintern\\b', '\\binternship\\b', '\\bapprentice\\b', '\\bjunior\\b', '\\bentry.level\\b',
  ],
  // Department/team keywords that strengthen confidence (not required).
  engineeringDepartmentPatterns: [
    '\\b(engineering|software|development|devops|sre|platform|infrastructure|cloud|security|quality|qa|data|machine learning|ml|mobile|web|frontend|backend|fullstack|full-stack|systems|research|hardware|firmware)\\b',
  ],
  // Require an engineering signal in title or department.
  requireEngineeringSignal: true,
  engineeringTitlePatterns: [
    '\\b(engineering|software|development|devops|sre|site reliability|platform|infrastructure|cloud|security|quality|qa|data|machine learning|ml|mobile|web|frontend|backend|back-end|front-end|fullstack|full-stack|systems|technical|technology|it|hardware|firmware|product engineering)\\b',
  ],
};

function toRegex(src) {
  try { return new RegExp(src, 'i'); } catch { return null; }
}

function anyMatch(text, patterns) {
  if (!text) return false;
  return patterns.some((p) => { const r = toRegex(p); return r ? r.test(text) : false; });
}

/**
 * Match a job title against the role policy.
 * @returns {{match:boolean, score:number, reasons:string[]}}
 */
export function matchRole(title, { department = '', team = '', config = null } = {}) {
  const cfg = { ...DEFAULT_ROLE_CONFIG, ...(config || {}) };
  const t = (title || '').trim();
  const reasons = [];
  if (!t) return { match: false, score: 0, reasons: ['empty title'] };

  const excluded = anyMatch(t, cfg.excludePatterns) || anyMatch(department, cfg.excludePatterns);
  if (excluded) return { match: false, score: 0, reasons: ['excluded keyword'] };

  const titleHit = anyMatch(t, cfg.titlePatterns);
  if (!titleHit) return { match: false, score: 0, reasons: ['title does not match engineering-manager/director patterns'] };
  reasons.push('title matches engineering manager/director pattern');

  let score = 3;
  const deptHit = anyMatch(`${department} ${team}`, cfg.engineeringDepartmentPatterns);
  const titleEng = anyMatch(t, cfg.engineeringTitlePatterns);
  if (deptHit) { score += 1; reasons.push('engineering department/team'); }
  if (titleEng) { score += 1; reasons.push('engineering keyword in title'); }

  if (cfg.requireEngineeringSignal && !deptHit && !titleEng) {
    return { match: false, score: 0, reasons: ['no engineering signal in title or department'] };
  }

  return { match: true, score, reasons };
}

/** Convenience: does this job match the configured role policy? */
export function jobMatchesRole(job, config = null) {
  return matchRole(job.title, { department: job.department || '', team: job.team || '', config }).match;
}
