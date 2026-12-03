// Applicant profile. Grounded facts only — nothing invented. Personal data
// defaults EMPTY. Facts can be seeded from a reviewed facts module but every
// fact stays user-editable.
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export function emptyProfile() {
  return {
    fullName: '', firstName: '', lastName: '', preferredName: '', pronouns: '', email: '', phone: '',
    location: { street: '', city: '', region: '', postalCode: '', country: '' },
    timezone: '',
    links: { website: '', portfolio: '', github: '', linkedin: '', other: [] },
    resumePath: '', coverLetterPath: '', extraAttachments: [],
    headline: '', summary: [], facts: [], experience: [], expertise: {},
    screening: {
      currentEmployer: '', currentTitle: '', yearsExperience: '',
      workAuthorization: '', requiresVisaSponsorship: '', authorizedCountries: [],
      willingToRelocate: '', remotePreference: '', salaryExpectation: '', salaryCurrency: '',
      noticePeriod: '', earliestStartDate: '', references: '', howDidYouHear: '',
      gender: '', race: '', ethnicity: '', veteranStatus: '', disabilityStatus: '', orientation: '',
    },
    customAnswers: {},
  };
}

export async function seedFactsFromModule(factsPath) {
  const mod = await import(pathToFileURL(path.resolve(factsPath)).href);
  const facts = mod.default || mod;
  const profile = emptyProfile();
  if (!facts || typeof facts !== 'object') return profile;
  profile.fullName = facts.name || '';
  profile.headline = facts.headline || '';
  profile.summary = Array.isArray(facts.summary) ? [...facts.summary] : [];
  profile.facts = [...(Array.isArray(facts.impact) ? facts.impact : []), ...profile.summary];
  profile.experience = (facts.experience || []).map((e) => ({
    company: e.company || '', title: Array.isArray(e.roles) ? e.roles.join('; ') : (e.role || ''),
    dates: e.dates || '', details: e.details || '', location: e.location || '',
  }));
  profile.expertise = facts.expertise || {};
  if (facts.contact?.linkedin) profile.links.linkedin = facts.contact.linkedin;
  const current = profile.experience[0];
  if (current) { profile.screening.currentEmployer = current.company || ''; profile.screening.currentTitle = (current.title || '').split(';')[0].trim(); }
  return profile;
}

export async function loadProfile(store, { seedFrom = null } = {}) {
  if (store.db.profile) return store.db.profile;
  let profile = emptyProfile();
  if (seedFrom) { try { profile = await seedFactsFromModule(seedFrom); } catch { profile = emptyProfile(); } }
  store.db.profile = profile; await store.save();
  return profile;
}

export function verifiedFacts(profile) {
  const facts = [];
  if (profile.headline) facts.push(profile.headline);
  for (const s of profile.summary || []) facts.push(s);
  for (const f of profile.facts || []) facts.push(f);
  for (const e of profile.experience || []) {
    const bits = [e.title, e.company, e.dates, e.details].filter(Boolean).join(' — ');
    if (bits) facts.push(bits);
  }
  for (const [cat, items] of Object.entries(profile.expertise || {})) if (Array.isArray(items) && items.length) facts.push(`${cat}: ${items.join(', ')}`);
  return facts.filter(Boolean);
}

export function applicantFields(profile) {
  const s = profile.screening || {}; const loc = profile.location || {}; const links = profile.links || {};
  const fullName = profile.fullName || [profile.firstName, profile.lastName].filter(Boolean).join(' ');
  return {
    fullName,
    firstName: profile.firstName || fullName.split(' ')[0] || '',
    lastName: profile.lastName || fullName.split(' ').slice(1).join(' ') || '',
    preferredName: profile.preferredName || profile.firstName || fullName.split(' ')[0] || '',
    pronouns: profile.pronouns || '', email: profile.email || '', phone: profile.phone || '',
    street: loc.street || '', city: loc.city || '', region: loc.region || '', postalCode: loc.postalCode || '', country: loc.country || '',
    locationString: [loc.city, loc.region, loc.country].filter(Boolean).join(', '), timezone: profile.timezone || '',
    website: links.website || '', portfolio: links.portfolio || links.website || '', github: links.github || '', linkedin: links.linkedin || '',
    resumePath: profile.resumePath || '', coverLetterPath: profile.coverLetterPath || '',
    currentEmployer: s.currentEmployer || '', currentTitle: s.currentTitle || '', yearsExperience: s.yearsExperience || '',
    workAuthorization: s.workAuthorization || '', requiresVisaSponsorship: s.requiresVisaSponsorship || '',
    willingToRelocate: s.willingToRelocate || '', remotePreference: s.remotePreference || '',
    salaryExpectation: s.salaryExpectation || '', salaryCurrency: s.salaryCurrency || '',
    noticePeriod: s.noticePeriod || '', earliestStartDate: s.earliestStartDate || '',
    references: s.references || '', howDidYouHear: s.howDidYouHear || '',
    gender: s.gender || '', race: s.race || s.ethnicity || '', veteranStatus: s.veteranStatus || '', disabilityStatus: s.disabilityStatus || '',
    headline: profile.headline || '', summary: (profile.summary || []).join(' '),
  };
}

export function profileGaps(profile) {
  const f = applicantFields(profile); const gaps = [];
  if (!f.fullName) gaps.push('fullName'); if (!f.email) gaps.push('email'); if (!f.phone) gaps.push('phone');
  if (!f.city && !f.locationString) gaps.push('location'); if (!f.resumePath) gaps.push('resumePath');
  const s = profile.screening || {};
  if (!s.workAuthorization && !s.requiresVisaSponsorship) gaps.push('workAuthorization');
  return gaps;
}
