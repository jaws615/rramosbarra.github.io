javascript:(function(){
var raw="{\"fields\":[{\"key\":\"fullName\",\"label\":\"fullName\",\"value\":\"Renzo Ramos\",\"aliases\":[\"full name\",\"full_name\",\"fullname\",\"name\",\"your name\",\"legal name\",\"candidate name\",\"applicant name\"]},{\"key\":\"firstName\",\"label\":\"firstName\",\"value\":\"Renzo\",\"aliases\":[\"first name\",\"first_name\",\"firstname\",\"given name\",\"givenname\",\"fname\"]},{\"key\":\"lastName\",\"label\":\"lastName\",\"value\":\"Ramos\",\"aliases\":[\"last name\",\"last_name\",\"lastname\",\"family name\",\"surname\",\"lname\"]},{\"key\":\"preferredName\",\"label\":\"preferredName\",\"value\":\"Renzo\",\"aliases\":[\"preferred name\",\"preferred_name\",\"nickname\",\"goes by\"]},{\"key\":\"linkedin\",\"label\":\"linkedin\",\"value\":\"https://www.linkedin.com/in/rramosbarra\",\"aliases\":[\"linkedin\",\"linkedin url\",\"linkedin profile\",\"linkedin link\"]},{\"key\":\"currentEmployer\",\"label\":\"currentEmployer\",\"value\":\"D&H Distributing\",\"aliases\":[\"current employer\",\"current company\",\"employer\",\"company\",\"who is your current or previous employer\",\"current or previous employer\"]},{\"key\":\"currentTitle\",\"label\":\"currentTitle\",\"value\":\"DevOps Manager\",\"aliases\":[\"current title\",\"current job title\",\"job title\",\"title\",\"current role\",\"previous job title\",\"current or previous job title\",\"what is your current or previous job title\"]},{\"key\":\"headline\",\"label\":\"headline\",\"value\":\"Engineering and DevOps leader\",\"aliases\":[\"headline\",\"professional headline\",\"tagline\"]},{\"key\":\"summary\",\"label\":\"summary\",\"value\":\"20+ years of experience across enterprise applications, cloud modernization, secure software delivery, and global team leadership. Has led onshore and offshore teams, managed mission-critical applications, established delivery practices, and partnered with executives on technical roadmaps.\",\"aliases\":[\"summary\",\"about\",\"about you\",\"bio\",\"professional summary\"]},{\"key\":\"cover_letter\",\"label\":\"Cover letter (draft)\",\"value\":\"Renzo Ramos\\nhttps://www.linkedin.com/in/rramosbarra\\n\\nDecember 1, 2026\\n\\nHiring Team at Reddit\\n\\nRE: Application for Engineering Manager, Ranking Platform\\n\\nDear Hiring Team,\\n\\nI'm writing to apply for Engineering Manager, Ranking Platform at Reddit. 20+ years of experience across enterprise applications, cloud modernization, secure software delivery, and global team leadership. I would welcome the chance to bring that experience to Reddit.\\n\\nWhat I can ground in my actual record relevant to this role:\\n\\n- DevOps Manager; Application Development Manager; Technical Lead — D&H Distributing — 2020–present — Leads DevOps strategy, Azure CI/CD modernization, automation, security integration, and team development for enterprise applications.\\n- leadership: Engineering management, Strategic roadmaps, Budget management, Talent development, Global teams\\n- Senior Consultant — J2 Interactive — 2020 — Served as system architect for an Angular healthcare application, established a testing framework, and coached teams on security and code quality.\\n\\nThe posting emphasizes “7+ years of experience building large-scale backend distributed systems, including substantial experience developing and shipping production software.”. Where my verified experience speaks to those points it is listed above; I haven't assumed anything beyond my record.\\n\\nThank you for your consideration. I'd be glad to discuss how my background fits Reddit's needs.\\n\\nSincerely,\\nRenzo Ramos\",\"kind\":\"long-text\",\"aliases\":[\"cover_letter\",\"cover letter\",\"coverletter\",\"cover_letter_text\",\"cover letter text\"],\"required\":false}],\"jobTitle\":\"Engineering Manager, Ranking Platform\",\"company\":\"Reddit\"}";var DATA=JSON.parse(raw);var FIELDS=DATA.fields||[];
var EEO=/gender|\bsex\b|race|ethnic|hispanic|latino|veteran|disabilit|orientation|sexual|lgbt|transgender|pronoun.*(prefer|other)|self.?identif|demographic|religion|marital|national origin|age\b|birth/i;var CAP=/captcha|recaptcha|hcaptcha|honeypot|honey.?pot|bot.?check|are you human|are you a robot/i;
function norm(s){return (s==null?'':String(s)).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
function labelFor(el){
  var parts=[];
  try{
    if(el.id){var l=document.querySelector('label[for="'+el.id.replace(/"/g,'\\"')+'"]');if(l)parts.push(l.textContent);}
    var w=el.closest?el.closest('label'):null;if(w)parts.push(w.textContent);
    if(el.getAttribute('aria-label'))parts.push(el.getAttribute('aria-label'));
    var lb=el.getAttribute('aria-labelledby');if(lb){lb.split(/\s+/).forEach(function(id){var n=document.getElementById(id);if(n)parts.push(n.textContent);});}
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
})();
