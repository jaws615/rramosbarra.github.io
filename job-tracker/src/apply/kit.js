// Application kit builder. Drafts + verified data only. NOTHING invented,
// NOTHING auto-submitted. Unknowns flagged [NEEDS INPUT].
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { extractApplicationQuestions } from './questions.js';
import { pickRelevantFacts } from './evidence.js';
import { applicantFields, profileGaps, verifiedFacts } from '../profile.js';
import { createDrafter } from './drafter.js';
import { buildPrefillFields, buildPrefillBookmarklet } from './prefill.js';
import { slug } from '../util.js';

export async function buildKit(job, profile, { outDir = null, drafterConfig = null } = {}) {
  const drafter = createDrafter(drafterConfig || {});
  const facts = verifiedFacts(profile);
  const fields = applicantFields(profile);
  const questions = extractApplicationQuestions(job);
  const evidence = pickRelevantFacts(job, profile, { max: 5 });

  const coverLetter = await drafter.coverLetter({ job, profile, evidence, applicationQuestions: questions });
  const screening = await drafter.screeningAnswers({ job, profile, evidence });

  const answered = questions.map((q) => {
    const sensitive = !!q.sensitive || q.section === 'demographic';
    const matchSlug = matchKey(q.question);
    const matching = matchSlug ? screening.find((s) => s.slug === matchSlug) : null;
    return {
      question: q.question, required: q.required, kind: q.kind,
      fieldNames: q.fieldNames || [], options: q.options || [], sensitive,
      answer: sensitive
        ? '[Voluntary self-identification — answer only if you choose; default is to decline. Nothing is pre-filled.]'
        : (matching?.answer ?? scaffold(q.question, evidence)),
      source: matching ? 'template' : 'scaffold',
      reviewRequired: true,
    };
  });

  // prefill payload = verified applicant fields (non-empty only) + safe drafts
  const prefillFields = buildPrefillFields(fields, {});
  prefillFields.push({
    key: 'cover_letter', label: 'Cover letter (draft)', value: coverLetter.text, kind: 'long-text',
    aliases: ['cover_letter', 'cover letter', 'coverletter', 'cover_letter_text', 'cover letter text'], required: false,
  });
  for (const a of answered) {
    if (a.sensitive || !a.fieldNames.length) continue;
    if (a.answer.includes('[NEEDS INPUT') || a.answer.includes('[Draft')) continue;
    for (const fn of a.fieldNames) {
      if (['resume', 'resume_text', 'cover_letter', 'cover_letter_text'].includes(fn)) continue;
      prefillFields.push({ key: fn, label: a.question, value: a.answer, kind: 'text', aliases: [fn], required: !!a.required });
    }
  }

  const bookmarklet = buildPrefillBookmarklet(prefillFields, { jobTitle: job.title, company: job.company });

  const kit = {
    generatedAt: new Date().toISOString(),
    drafter: drafter.kind,
    job: {
      id: job.id, title: job.title, company: job.company, location: job.location,
      remote: job.remote, applyUrl: job.applyUrl, canonicalUrl: job.canonicalUrl,
      source: job.source, postedAt: job.postedAt, employmentType: job.employmentType,
      salary: job.salary, match: job.match, attribution: job.attribution || null,
    },
    profileGaps: profileGaps(profile),
    fields,
    evidence,
    verifiedFactCount: facts.length,
    questions: answered,
    standardScreening: screening,
    coverLetter,
    prefill: { bookmarklet, fieldCount: prefillFields.length },
    attachments: {
      resume: profile.resumePath || '[NEEDS INPUT: path to your resume file — upload manually; browsers block programmatic file fill]',
      coverLetterPath: profile.coverLetterPath || '(use generated cover-letter.md draft; review first)',
      extra: profile.extraAttachments || [],
    },
    notes: KIT_NOTES,
    sources: sourceNotes(job),
  };

  if (outDir) await writeKitFiles(kit, outDir);
  return kit;
}

const KIT_NOTES = [
  'DRAFTS ONLY. Review every field and claim before submitting. Nothing is submitted for you.',
  '[NEEDS INPUT ...] markers = information only you can provide; the app does not guess.',
  'Voluntary self-identification (EEO) questions are never pre-filled.',
  'File uploads (resume/cover letter) cannot be set programmatically by a bookmarklet; attach manually.',
  'Verify that submitting is permitted by the job board/company; this tool does not auto-submit.',
];

function sourceNotes(job) {
  const notes = [];
  if (job.source === 'remoteok') notes.push('Source: RemoteOK — attribution required: link back (follow) to the URL and mention RemoteOK as source.');
  if (job.source === 'weworkremotely') notes.push('Source: We Work Remotely — link back to the original posting.');
  if (job.attribution) notes.push(job.attribution);
  notes.push(`Source: ${job.source} ${job.canonicalUrl || ''}`.trim());
  return [...new Set(notes)];
}

function scaffold(question, evidence) {
  const rel = evidence.length ? `\n\nRelevant verified facts from your profile:\n${evidence.map((e) => `- ${e}`).join('\n')}` : '';
  return `[Draft — replace with your own honest answer.]${rel}\n\n[NEEDS INPUT: answer "${question}" in your own words; nothing is pre-written; do not invent.]`;
}

const KEY_HINTS = [
  ['visa-sponsorship', /sponsorship|visa/], ['work-authorization', /authorized|authorisation|authorization|right to work/],
  ['salary-expectation', /salary|compensation|pay expectation/], ['notice-period', /notice|start date|earliest|availability|when can you start/],
  ['relocation', /relocate|relocation/], ['remote-preference', /remote|hybrid|onsite|on-site/],
  ['greatest-weakness', /weakness|area for growth|improvement/], ['greatest-strength', /strength/],
  ['experience-managing-teams', /managing|leadership experience|management experience/],
  ['why-this-company', /why.*(company|us\b|work here)/], ['why-this-role', /why.*(role|job|interested)/],
  ['tell-us-about-yourself', /about yourself/], ['how-did-you-hear', /how did you hear|how did you find/],
  ['years-experience', /years of experience|how many years/], ['current-title', /current title/], ['current-employer', /current employer|current company/],
  ['questions-for-us', /questions for/], ['references', /references/], ['why-leaving', /why are you leaving/],
];
function matchKey(question) {
  const q = (question || '').toLowerCase();
  for (const [s, re] of KEY_HINTS) if (re.test(q)) return s;
  return null;
}

async function writeKitFiles(kit, outDir) {
  await fs.mkdir(outDir, { recursive: true });
  const json = JSON.stringify(kit, (k, v) => k === 'bookmarklet' ? `[bookmarklet ${String(v).length} chars -> see prefill.js]` : v, 2);
  await fs.writeFile(path.join(outDir, 'kit.json'), json, 'utf8');
  await fs.writeFile(path.join(outDir, 'kit.md'), renderKitMarkdown(kit), 'utf8');
  await fs.writeFile(path.join(outDir, 'cover-letter.md'), kit.coverLetter.text + '\n', 'utf8');
  await fs.writeFile(path.join(outDir, 'prefill.js'), kit.prefill.bookmarklet + '\n', 'utf8');
  await fs.writeFile(path.join(outDir, 'prefill-bookmarklet.txt'), kit.prefill.bookmarklet + '\n', 'utf8');
}

export function renderKitMarkdown(kit) {
  const L = [];
  L.push(`# Application kit: ${kit.job.title} @ ${kit.job.company}`);
  L.push('');
  L.push(`- **Apply URL:** ${kit.job.applyUrl || kit.job.canonicalUrl || '(see source)'}`);
  L.push(`- **Source:** ${kit.job.source} · ${kit.job.canonicalUrl || ''}`);
  L.push(`- **Location:** ${kit.job.location || 'unspecified'} · **Remote:** ${kit.job.remote === null ? 'unknown' : kit.job.remote}`);
  L.push(`- **Drafter:** ${kit.drafter} · **Generated:** ${kit.generatedAt}`);
  L.push('');
  L.push(kit.notes.map((n) => `> ${n}`).join('\n'));
  L.push('');
  if (kit.profileGaps.length) {
    L.push(`## ⚠ Profile gaps (fill in your profile; nothing is guessed)`);
    L.push(kit.profileGaps.map((g) => `- ${g}`).join('\n'));
    L.push('');
  }
  L.push(`## Fields for prefill / copy-paste`);
  L.push('| Field | Value |');
  L.push('|---|---|');
  for (const [k, v] of Object.entries(kit.fields)) {
    if (!v) continue;
    L.push(`| ${k} | ${String(v).replace(/\|/g, '\\|').slice(0, 200)} |`);
  }
  const emptyKeys = Object.entries(kit.fields).filter(([, v]) => !v).map(([k]) => k);
  if (emptyKeys.length) L.push(`| _(empty — NEEDS INPUT)_ | ${emptyKeys.join(', ')} |`);
  L.push('');
  L.push(`## Cover letter (DRAFT — review every claim)`);
  L.push(kit.coverLetter.text);
  L.push('');
  if (kit.coverLetter.note) L.push(`> ${kit.coverLetter.note}`);
  L.push('');
  if (kit.questions.length) {
    L.push(`## Application questions & draft answers`);
    for (const q of kit.questions) {
      L.push(`### ${q.question}${q.required ? ' *(required)*' : ''}${q.sensitive ? ' *(voluntary/EEO)*' : ''}`);
      if (q.options?.length) L.push(`Options: ${q.options.join(' · ')}`);
      L.push('');
      L.push(q.answer);
      L.push('');
    }
  }
  L.push(`## Verified evidence used`);
  L.push(kit.evidence.length ? kit.evidence.map((e) => `- ${e}`).join('\n') : '_none matched_');
  L.push('');
  L.push(`## Browser prefill`);
  L.push('Create a bookmark, name it e.g. `Prefill job app`, paste `prefill.js` contents as the URL.');
  L.push('Open the application form on the job site, click the bookmark, REVIEW everything, then submit yourself.');
  L.push('It never submits; file uploads must be attached manually.');
  L.push('');
  L.push(`## Attachments`);
  L.push(`- Resume: ${kit.attachments.resume}`);
  L.push(`- Cover letter file: ${kit.attachments.coverLetterPath}`);
  L.push('');
  L.push(`## Source & attribution`);
  L.push(kit.sources.map((s) => `- ${s}`).join('\n'));
  return L.join('\n');
}

export function kitDirName(job) {
  return `${slug(job.company || 'company')}--${slug(job.title || 'role')}--${job.id}`;
}
