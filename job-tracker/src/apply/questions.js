// Extract application questions. Structured source questions (e.g. Greenhouse
// ?questions=true) are preserved verbatim; conservative text scan adds
// question-like lines. Nothing invented.
const COMMON_QUESTION_PATTERNS = [
  /why (do you want|are you interested|us|this (role|company|job|team))/i, /tell (us|me) about (yourself|a time|your)/i,
  /describe (a time|your|how you|the)/i, /what (is|'s) your (greatest|biggest|proudest)/i, /how many years/i,
  /are you (legally )?authorized/i, /do you require (visa )?sponsorship/i, /will you now or in the future require/i,
  /are you willing to relocate/i, /what (are your )?salary/i, /desired (salary|compensation)/i, /notice period/i,
  /earliest (start|available)/i, /when (can|could) you start/i, /have you (ever )?(worked|been) (at|for|with)/i,
  /do you have (any )?(conflicts|references)/i, /how did you (hear|find)/i, /why are you leaving/i, /cover letter/i,
  /anything else/i, /preferred (name|pronouns)/i, /voluntary self.identification/i, /gender|race|ethnicity|veteran|disability/i,
];

export function extractApplicationQuestions(job) {
  const out = []; const seen = new Set();
  const push = (q) => { const key = (q.question || '').toLowerCase().replace(/\s+/g, ' ').trim(); if (!key || seen.has(key)) return; seen.add(key); out.push(q); };

  for (const sq of job.applicationQuestions || []) {
    push({ question: sq.label, required: !!sq.required, kind: kindOfFields(sq.fields), source: 'source-structured', fieldNames: (sq.fields || []).map((f) => f.name), options: (sq.fields || []).flatMap((f) => (f.values || []).map((v) => v.label)), section: sq.section || 'application', sensitive: sq.section === 'demographic' });
  }

  const lines = (job.description || '').split('\n').map((l) => l.trim()).filter(Boolean); let inQuestionsSection = false;
  for (const line of lines) {
    if (/application questions|questions for you|to apply.*answer|please answer/i.test(line)) { inQuestionsSection = true; continue; }
    const cleaned = line.replace(/^[-*•\d.)\s]+/, '').trim();
    const isQuestion = cleaned.endsWith('?') || COMMON_QUESTION_PATTERNS.some((re) => re.test(cleaned));
    if (!isQuestion || cleaned.length < 8 || cleaned.length > 300 || looksLikeNoise(cleaned)) continue;
    push({ question: cleaned, required: null, kind: 'text', source: inQuestionsSection ? 'description-section' : 'description', fieldNames: [], options: [], section: 'application', sensitive: /gender|race|ethnicity|veteran|disability|orientation/i.test(cleaned) });
  }
  return out;
}

function kindOfFields(fields) {
  const types = (fields || []).map((f) => f.type);
  if (types.some((t) => /file/i.test(t))) return 'file'; if (types.some((t) => /textarea/i.test(t))) return 'long-text';
  if (types.some((t) => /select/i.test(t))) return 'select'; if (types.some((t) => /checkbox/i.test(t))) return 'checkbox';
  if (types.some((t) => /radio/i.test(t))) return 'radio'; return 'text';
}
function looksLikeNoise(s) { return /^(https?:|www\.)/i.test(s) || s.split(' ').length < 3; }
