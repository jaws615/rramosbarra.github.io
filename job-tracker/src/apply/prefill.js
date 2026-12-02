// Browser prefill assistant → self-contained bookmarklet generator.
//
// SAFETY CONTRACT (this runs in page context on third-party sites):
//  - Fills ONLY empty fields, ONLY with values from the user's verified kit.
//  - Dispatches input/change/blur; NEVER clicks submit; NEVER submits a form;
//    NEVER navigates; makes NO network calls; sends NOTHING anywhere.
//  - NEVER fills file inputs; NEVER fills CAPTCHA/honeypots; NEVER fills
//    voluntary self-identification (EEO) fields; skips checkboxes/radios unless
//    explicitly provided. Highlights every field it touched; shows a review
//    banner. Human always reviews and submits. No bot-protection circumvention.

const ALIASES = {
  firstName: ['first name', 'first_name', 'firstname', 'given name', 'givenname', 'fname'],
  lastName: ['last name', 'last_name', 'lastname', 'family name', 'surname', 'lname'],
  fullName: ['full name', 'full_name', 'fullname', 'name', 'your name', 'legal name', 'candidate name', 'applicant name'],
  preferredName: ['preferred name', 'preferred_name', 'nickname', 'goes by'],
  email: ['email', 'e-mail', 'email address', 'email_address', 'mail'],
  phone: ['phone', 'telephone', 'mobile', 'phone number', 'tel', 'phone_number', 'contact number'],
  street: ['street', 'address', 'address line 1', 'address_line_1', 'street address', 'address1'],
  city: ['city', 'town', 'locality'],
  region: ['state', 'province', 'region', 'state/province', 'state province'],
  postalCode: ['zip', 'zip code', 'zipcode', 'postal', 'postal code', 'postcode'],
  country: ['country', 'nation', 'country of residence'],
  locationString: ['location', 'where are you based', 'current location', 'city and state', 'city, state'],
  timezone: ['timezone', 'time zone'],
  website: ['website', 'personal site', 'homepage', 'url', 'web site'],
  portfolio: ['portfolio', 'portfolio url', 'portfolio link'],
  github: ['github', 'github url', 'github profile', 'github username'],
  linkedin: ['linkedin', 'linkedin url', 'linkedin profile', 'linkedin link'],
  currentEmployer: ['current employer', 'current company', 'employer', 'company', 'who is your current or previous employer', 'current or previous employer'],
  currentTitle: ['current title', 'current job title', 'job title', 'title', 'current role', 'previous job title', 'current or previous job title', 'what is your current or previous job title'],
  yearsExperience: ['years of experience', 'years experience', 'how many years', 'total experience'],
  workAuthorization: ['work authorization', 'authorized to work', 'work permit', 'work authorisation', 'right to work'],
  requiresVisaSponsorship: ['sponsorship', 'visa sponsorship', 'require sponsorship', 'will you now or in the future require', 'need sponsorship'],
  willingToRelocate: ['relocate', 'willing to relocate', 'relocation'],
  remotePreference: ['remote', 'remote preference', 'work preference', 'workplace preference', 'hybrid'],
  noticePeriod: ['notice period', 'notice_period'],
  earliestStartDate: ['start date', 'earliest start', 'available start', 'availability', 'when can you start'],
  salaryExpectation: ['salary', 'salary expectation', 'desired salary', 'compensation', 'expected salary', 'salary range', 'pay expectation'],
  references: ['references'],
  howDidYouHear: ['how did you hear', 'how did you find', 'referral source', 'source', 'where did you hear'],
  pronouns: ['pronouns'],
  headline: ['headline', 'professional headline', 'tagline'],
  summary: ['summary', 'about', 'about you', 'bio', 'professional summary'],
  cover_letter: ['cover letter', 'cover_letter', 'coverletter', 'covering letter'],
  cover_letter_text: ['cover letter text', 'cover_letter_text', 'covering letter text'],
};

// Voluntary self-identification & protected — NEVER auto-fill. Superset safety net.
const EEO_PATTERN = /gender|\bsex\b|race|ethnic|hispanic|latino|veteran|disabilit|orientation|sexual|lgbt|transgender|pronoun.*(prefer|other)|self.?identif|demographic|religion|marital|national origin|age\b|birth/i;
const CAPTCHA_PATTERN = /captcha|recaptcha|hcaptcha|honeypot|honey.?pot|bot.?check|are you human|are you a robot/i;

export function buildPrefillFields(applicantFields, { coverLetterText = null, resumeText = null, additionalFields = [] } = {}) {
  const fields = [];
  for (const [key, value] of Object.entries(applicantFields)) {
    if (value === '' || value == null) continue;             // never invent
    if (EEO_PATTERN.test(key)) continue;                     // never prefill EEO
    fields.push({ key, label: key, value: String(value), aliases: ALIASES[key] || [key] });
  }
  // skip EEO-ish keys coming from applicant map
  // cover letter draft
  if (coverLetterText) {
    fields.push({ key: 'cover_letter_text', label: 'Cover letter (draft)', value: coverLetterText, aliases: ALIASES.cover_letter_text });
  }
  for (const extra of additionalFields) {
    for (const name of extra.names || []) {
      if (EEO_PATTERN.test(name)) continue;
      fields.push({ key: name, label: extra.label || name, value: String(extra.value ?? ''), aliases: [name] });
    }
  }
  return fields;
}

export function buildPrefillBookmarklet(fields, { jobTitle = '', company = '' } = {}) {
  const payload = { fields, jobTitle, company };
  const data = JSON.stringify(payload)
    .replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return `javascript:(function(){${PREFILL_JS.replace('__PAYLOAD__', JSON.stringify(data))}})();`;
}

// Self-contained ES5-ish page script. NOTE: __PAYLOAD__ is a JSON string literal
// containing JSON; we JSON.parse it. No external references. No network.
const PREFILL_JS = `
var raw=__PAYLOAD__;var DATA=JSON.parse(raw);var FIELDS=DATA.fields||[];
var EEO=${EEO_PATTERN.toString()};var CAP=${CAPTCHA_PATTERN.toString()};
function norm(s){return (s==null?'':String(s)).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
function labelFor(el){
  var parts=[];
  try{
    if(el.id){var l=document.querySelector('label[for="'+el.id.replace(/"/g,'\\\\"')+'"]');if(l)parts.push(l.textContent);}
    var w=el.closest?el.closest('label'):null;if(w)parts.push(w.textContent);
    if(el.getAttribute('aria-label'))parts.push(el.getAttribute('aria-label'));
    var lb=el.getAttribute('aria-labelledby');if(lb){lb.split(/\\s+/).forEach(function(id){var n=document.getElementById(id);if(n)parts.push(n.textContent);});}
    if(el.placeholder)parts.push(el.placeholder);
    if(el.name)parts.push(el.name);if(el.id)parts.push(el.id);if(el.title)parts.push(el.title);
    var prev=el.previousElementSibling;if(prev&&/^(label|span|div|p)$/i.test(prev.tagName))parts.push(prev.textContent||'');
  }catch(e){}
  return parts.join(' ');
}
function score(sig,f){
  var s=norm(sig);if(!s)return 0;var best=0;
  var names=[f.key,f.label].concat(f.aliases||[]);
  for(var i=0;i<names.length;i++){
    var a=norm(names[i]);if(!a)continue;
    if(s===a)return 1000;
    if(s.indexOf(a)>=0)best=Math.max(best,60+a.length);
    if(a.indexOf(s)>=0&&s.length>=3)best=Math.max(best,50);
    var at=a.split(' ');var st=s.split(' ');var hit=0;
    for(var j=0;j<at.length;j++){if(st.indexOf(at[j])>=0)hit++;}
    if(at.length&&hit===at.length)best=Math.max(best,45+a.length);
    else if(hit>0)best=Math.max(best,hit*10);
  }
  return best;
}
function isTextField(el){
  if(el.disabled||el.readOnly)return false;
  var tag=el.tagName.toLowerCase();if(tag!=='input'&&tag!=='textarea'&&tag!=='select')return false;
  var type=(el.getAttribute('type')||'text').toLowerCase();
  if(['hidden','submit','button','reset','image','file','checkbox','radio','range','color'].indexOf(type)>=0)return false;
  return true;
}
function fill(el,val){
  if(el.tagName.toLowerCase()==='select'){
    var nv=norm(val);var chosen=-1;var opts=el.options;
    for(var i=0;i<opts.length;i++){if(norm(opts[i].textContent)===nv||norm(opts[i].value)===nv){chosen=i;break;}}
    if(chosen<0){for(var i=0;i<opts.length;i++){var ot=norm(opts[i].textContent);if(ot&&nv&&(ot.indexOf(nv)>=0||nv.indexOf(ot)>=0)){chosen=i;break;}}}
    if(chosen<0)return false;el.selectedIndex=chosen;
  }else{el.value=val;}
  ['input','change','blur'].forEach(function(ev){try{el.dispatchEvent(new Event(ev,{bubbles:true}));}catch(e){}});
  return true;
}
var els=Array.prototype.slice.call(document.querySelectorAll('input,textarea,select'));
var used={},filled=[],files=[],skippedEEO=0;
for(var k=0;k<els.length;k++){
  var el=els[k];var sig=labelFor(el);var sn=norm(sig);
  if((el.getAttribute('type')||'').toLowerCase()==='file'){files.push(sn.slice(0,70));continue;}
  if(EEO.test(sn)||CAP.test(sn)){skippedEEO++;continue;}
  if(!isTextField(el))continue;
  if((el.value||'').trim())continue; /* only empty */
  var best=null,bs=0;
  for(var i=0;i<FIELDS.length;i++){if(used[i])continue;var sc=score(sn,FIELDS[i]);if(sc>bs){bs=sc;best={i:i,f:FIELDS[i]};}}
  if(best&&bs>=40&&fill(el,best.f.value)){
    used[best.i]=1;filled.push(sn.slice(0,60)||el.name||el.id||'field');
    el.style.outline='2px solid #1a7f37';el.style.backgroundColor='rgba(26,127,55,.08)';
  }
}
var b=document.createElement('div');
b.style.cssText='position:fixed;z-index:2147483647;right:12px;bottom:12px;max-width:380px;max-height:60vh;overflow:auto;background:#fff;color:#111;border:2px solid #1a7f37;border-radius:8px;padding:12px 14px;font:13px/1.45 system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.25)';
var html='<b>Job-tracker prefill</b><br>'+filled.length+' field(s) filled (highlighted).<br><i>Review EVERYTHING. Nothing was submitted. Nothing invented.</i>';
if(files.length)html+='<br><br><b>Attach files manually:</b><br>'+files.slice(0,6).join('<br>');
if(skippedEEO)html+='<br><br>Voluntary self-ID / CAPTCHA fields left untouched ('+skippedEEO+').';
html+='<br><br><button style="padding:4px 10px;cursor:pointer">close</button>';
b.innerHTML=html;b.querySelector('button').onclick=function(){b.parentNode.removeChild(b);};
document.body.appendChild(b);
`;

export function prefillSafetyNotes() {
  return [
    'Only empty fields are filled; only verified kit values are used; nothing invented.',
    'Never submits; never clicks; never navigates; no network calls; no data leaves the page.',
    'Never fills file inputs; never fills CAPTCHA/honeypots; never fills voluntary self-identification (EEO).',
    'Human reviews and submits. Respect the job board\'s Terms of Service.',
  ];
}
