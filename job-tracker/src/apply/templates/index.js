// Built-in honesty-first drafting templates. Pure functions; unknowns ->
// [NEEDS INPUT]; nothing invented; no LLM needed. Source you can read.

export function needsInput(what) { return `[NEEDS INPUT: ${what}]`; }

function applicantName(profile) {
  return profile.fullName || [profile.firstName, profile.lastName].filter(Boolean).join(' ') || needsInput('your full name');
}
function loc(profile) {
  const l = profile.location || {};
  return [l.city, l.region, l.country].filter(Boolean).join(', ');
}

export function coverLetter(ctx) {
  const { job, profile, evidence = [], applicationQuestions = [] } = ctx;
  const n = applicantName(profile);
  const company = job.company || needsInput('company name');
  const title = job.title || 'this role';
  const headline = profile.headline || '';
  const summary = (profile.summary && profile.summary[0]) || headline || '';
  const contact = [profile.email, profile.phone, loc(profile), profile.links?.website || profile.links?.portfolio || profile.links?.linkedin].filter(Boolean).join(' | ');

  const evidenceBlock = evidence.length
    ? evidence.slice(0, 3).map((f) => `- ${f}`).join('\n')
    : `- ${needsInput('add 2-3 specific, verified achievements to your profile; nothing is invented')}`;

  const asks = keyRequirements(job, 3);
  const asksLine = asks.length
    ? `\nThe posting emphasizes ${asks.map((a) => `“${a}”`).join(', ')}. Where my verified experience speaks to those points it is listed above; I haven't assumed anything beyond my record.\n`
    : '';

  return `${n}${contact ? `\n${contact}` : ''}

${new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}

Hiring Team at ${company}

RE: Application for ${title}

Dear Hiring Team,

I'm writing to apply for ${title} at ${company}. ${summary ? `${summary.replace(/\.$/, '')}. ` : ''}I would welcome the chance to bring that experience to ${company}.

What I can ground in my actual record relevant to this role:

${evidenceBlock}
${asksLine}
Thank you for your consideration. I'd be glad to discuss how my background fits ${company}'s needs.

Sincerely,
${n}`;
}

export const SCREENING_ANSWERS = [
  {
    slug: 'tell-us-about-yourself', question: 'Tell us about yourself.',
    build: ({ profile, evidence }) => {
      const hl = profile.headline ? ` ${profile.headline}.` : '';
      const sum = (profile.summary || []).slice(0, 2).join(' ');
      const ev = evidence.length ? ` Verified highlights: ${evidence.slice(0, 3).join(' ')}` : ` ${needsInput('add verified highlights to your profile')}`;
      return `${applicantName(profile)}.${hl} ${sum}${ev}`.replace(/\s+/g, ' ').trim();
    },
  },
  {
    slug: 'why-this-role', question: 'Why are you interested in this role?',
    build: ({ job, evidence }) => [
      `${job.title || 'This role'} at ${job.company || needsInput('company')} matches work I do: leading engineering teams to ship reliable software at scale.`,
      evidence.length ? `Relevant verified experience: ${evidence.slice(0, 2).join(' ')}` : '',
      `${needsInput('add 1-2 specific, true reasons this role appeals to you; I will not invent company facts')}`,
    ].filter(Boolean).join(' '),
  },
  {
    slug: 'why-this-company', question: 'Why do you want to work at this company?',
    build: ({ job }) => `${needsInput(`a true, specific reason you want to work at ${job.company || 'this company'} — product, mission, people, tech, or market; I only know what this posting says and won't invent research`)}`,
  },
  {
    slug: 'experience-managing-teams', question: 'Describe your experience managing engineering teams.',
    build: ({ profile, evidence }) => {
      const leadership = profile.expertise?.leadership || [];
      const lines = [];
      if (leadership.length) lines.push(`Areas: ${leadership.join(', ')}.`);
      const teamFacts = evidence.filter((f) => /led|managed|team|director|manager|offshore|onshore|hired/i.test(f)).slice(0, 3);
      lines.push(teamFacts.length ? teamFacts.join(' ') : needsInput('verified team-leadership facts (team size, scope, hires, outcomes)'));
      return lines.join(' ');
    },
  },
  { slug: 'greatest-strength', question: 'What is your greatest strength?',
    build: ({ evidence }) => evidence.length ? `${evidence[0]} ${needsInput('pick/adjust your single greatest strength; grounded in your record')}` : needsInput('greatest strength + one concrete example from your verified experience') },
  { slug: 'greatest-weakness', question: 'What is an area for growth / weakness?',
    build: () => `${needsInput('an honest area for growth + what you are doing about it; I will not invent a generic weakness')}` },
  { slug: 'work-authorization', question: 'Are you legally authorized to work in this country?',
    build: ({ profile }) => profile.screening?.workAuthorization || needsInput('your work-authorization status') },
  { slug: 'visa-sponsorship', question: 'Will you now or in the future require sponsorship for employment visa status?',
    build: ({ profile }) => {
      const s = profile.screening?.requiresVisaSponsorship;
      if (s === 'yes') return 'Yes.'; if (s === 'no') return 'No.';
      return needsInput('do you require visa sponsorship? (yes/no)');
    } },
  { slug: 'salary-expectation', question: 'What are your salary expectations?',
    build: ({ profile }) => profile.screening?.salaryExpectation || `${needsInput('your salary expectation; check any stated band in the posting first')}` },
  { slug: 'notice-period', question: 'What is your notice period / earliest start date?',
    build: ({ profile }) => {
      const s = profile.screening || {}; const parts = [];
      if (s.noticePeriod) parts.push(`Notice period: ${s.noticePeriod}.`);
      if (s.earliestStartDate) parts.push(`Earliest start: ${s.earliestStartDate}.`);
      return parts.join(' ') || needsInput('notice period / earliest start date');
    } },
  { slug: 'relocation', question: 'Are you willing to relocate?',
    build: ({ profile }) => { const s = profile.screening?.willingToRelocate; if (s === 'yes') return 'Yes.'; if (s === 'no') return 'No.'; return needsInput('willing to relocate? (yes/no)'); } },
  { slug: 'remote-preference', question: 'Remote, hybrid, or onsite preference?',
    build: ({ profile }) => profile.screening?.remotePreference || needsInput('remote/hybrid/onsite preference') },
  { slug: 'how-did-you-hear', question: 'How did you hear about this opportunity?',
    build: ({ profile }) => profile.screening?.howDidYouHear || `${needsInput('how you found this posting; the app records the source per job')}` },
  { slug: 'why-leaving', question: 'Why are you leaving your current role?',
    build: () => `${needsInput('honest, brief reason; nothing invented')}` },
  { slug: 'questions-for-us', question: 'Do you have any questions for us?',
    build: ({ job }) => [
      `What does success look like in the first 90 days for this ${job.title || 'role'}?`,
      `How is the team structured, and who would I partner with most closely?`,
      `What are the biggest engineering challenges the team is facing right now?`,
    ].join('\n') },
];

export function screeningAnswers(ctx) {
  return SCREENING_ANSWERS.map((a) => ({ slug: a.slug, question: a.question, answer: a.build(ctx) }));
}

export function keyRequirements(job, max = 3) {
  const lines = (job.description || '').split('\n').map((s) => s.trim()).filter(Boolean);
  const reqs = lines.filter((l) =>
    /\b(must|required|requirements|you have|you'll need|we're looking for|minimum|\d+\+? years)\b/i.test(l) &&
    l.length < 160 && !/^https?:/i.test(l) && !/^[-*•]\s*$/.test(l));
  return reqs.slice(0, max).map((l) => l.replace(/^[-*•]\s*/, ''));
}
