// Minimal local UI. Talks only to 127.0.0.1 server. No external calls.
const $ = (s) => document.querySelector(s);
let STATUSES = [];
let JOBS = [];

async function api(path, opts) {
  const res = await fetch(path, opts);
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
  return res.json();
}

async function init() {
  STATUSES = await api('/api/statuses');
  const sel = $('#status-filter');
  for (const s of STATUSES) {
    const o = document.createElement('option');
    o.value = s;
    o.textContent = s;
    sel.appendChild(o);
  }

  sel.addEventListener('change', renderJobs);
  $('#query').addEventListener('input', renderJobs);
  $('#crawl').addEventListener('click', crawl);
  $('#refresh').addEventListener('click', reload);
  $('#profile-link').addEventListener('click', (ev) => {
    ev.preventDefault();
    toggleProfile();
  });
  $('#save-profile').addEventListener('click', saveProfile);
  $('#drafter').addEventListener('change', saveDrafter);
  $('#close-kit').addEventListener('click', () => $('#kit-panel').classList.add('hidden'));

  await Promise.all([reload(), loadProfile()]);
}

async function reload() {
  JOBS = await api('/api/jobs');
  renderJobs();
}

async function crawl() {
  const btn = $('#crawl');
  btn.disabled = true;
  $('#crawl-status').textContent = 'crawling…';
  try {
    const res = await api('/api/crawl', { method: 'POST' });
    const s = res.summary || res;
    const errCount = (s.sources || []).filter((src) => !src.ok).length;
    $('#crawl-status').textContent = `+${s.added ?? 0} new · ${s.updated ?? 0} updated · ${s.duplicates ?? 0} dup · ${errCount} source errors`;
    await reload();
  } catch (e) {
    $('#crawl-status').textContent = 'error: ' + e.message;
  } finally {
    btn.disabled = false;
  }
}

function toggleProfile() {
  const panel = $('#profile');
  const willShow = panel.classList.contains('hidden');
  panel.classList.toggle('hidden');
  if (willShow) {
    loadProfile().catch(() => {});
    panel.scrollIntoView({ behavior: 'smooth' });
  }
}

async function loadProfile() {
  const { profile, gaps, drafter } = await api('/api/profile');
  const p = profile || {};
  const loc = p.location || {};
  const links = p.links || {};
  const scr = p.screening || {};

  $('#p-fullName').value = p.fullName || '';
  $('#p-email').value = p.email || '';
  $('#p-phone').value = p.phone || '';
  $('#p-city').value = loc.city || '';
  $('#p-region').value = loc.region || '';
  $('#p-country').value = loc.country || '';
  $('#p-linkedin').value = links.linkedin || '';
  $('#p-portfolio').value = links.portfolio || links.website || '';
  $('#p-resumePath').value = p.resumePath || '';
  $('#p-workAuthorization').value = scr.workAuthorization || '';
  $('#p-requiresVisaSponsorship').value = scr.requiresVisaSponsorship || '';
  $('#p-salaryExpectation').value = scr.salaryExpectation || '';
  $('#p-noticePeriod').value = scr.noticePeriod || '';
  $('#p-earliestStartDate').value = scr.earliestStartDate || '';
  $('#p-yearsExperience').value = scr.yearsExperience || '';
  $('#p-remotePreference').value = scr.remotePreference || '';
  $('#drafter').value = drafter || 'template';
  renderGaps(gaps);
}

function renderGaps(gaps) {
  const el = $('#gaps');
  el.textContent = gaps && gaps.length ? `Profile gaps: ${gaps.join(', ')}` : '';
}

async function saveProfile() {
  const btn = $('#save-profile');
  btn.disabled = true;
  try {
    const patch = {
      fullName: $('#p-fullName').value.trim(),
      email: $('#p-email').value.trim(),
      phone: $('#p-phone').value.trim(),
      resumePath: $('#p-resumePath').value.trim(),
      location: {
        city: $('#p-city').value.trim(),
        region: $('#p-region').value.trim(),
        country: $('#p-country').value.trim(),
      },
      links: {
        linkedin: $('#p-linkedin').value.trim(),
        portfolio: $('#p-portfolio').value.trim(),
      },
      screening: {
        workAuthorization: $('#p-workAuthorization').value.trim(),
        requiresVisaSponsorship: $('#p-requiresVisaSponsorship').value,
        salaryExpectation: $('#p-salaryExpectation').value.trim(),
        noticePeriod: $('#p-noticePeriod').value.trim(),
        earliestStartDate: $('#p-earliestStartDate').value.trim(),
        yearsExperience: $('#p-yearsExperience').value.trim(),
        remotePreference: $('#p-remotePreference').value,
      },
    };
    const { gaps } = await api('/api/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    renderGaps(gaps);
    $('#crawl-status').textContent = 'Profile saved.';
  } catch (e) {
    $('#crawl-status').textContent = 'error saving profile: ' + e.message;
  } finally {
    btn.disabled = false;
  }
}

async function saveDrafter() {
  try {
    await api('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ drafter: $('#drafter').value }),
    });
  } catch (e) {
    $('#crawl-status').textContent = 'error saving drafter: ' + e.message;
  }
}

function renderJobs() {
  const status = $('#status-filter').value;
  const q = $('#query').value.toLowerCase();
  const list = JOBS.filter((j) => (!status || j.status === status) &&
    (!q || `${j.title || ''} ${j.company || ''} ${j.location || ''} ${j.description || ''}`.toLowerCase().includes(q)));

  const el = $('#jobs');
  const empty = $('#empty');
  el.innerHTML = '';

  if (!list.length) {
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');

  for (const j of list) {
    const card = document.createElement('div');
    card.className = 'job';
    card.innerHTML = `
      <div class="jobHead">
        <div><b>${esc(j.title)}</b> <span class="muted">@ ${esc(j.company)}</span>
        <div class="muted">${esc(j.location || 'loc?')} · ${esc(j.source)} · ${j.remote === true ? 'remote' : j.remote === false ? 'onsite/hybrid' : 'remote?'}${j.salary ? ' · ' + esc(salaryStr(j.salary)) : ''}</div></div>
        <span class="badge">${esc(j.status)}</span>
      </div>
      <div class="jobActions">
        <a class="btn" href="${esc(j.applyUrl)}" target="_blank" rel="noopener noreferrer">open posting ↗</a>
        <button data-id="${esc(j.id)}" class="kitBtn">build kit</button>
        <select data-id="${esc(j.id)}" class="statusSel">${STATUSES.map((s) => `<option value="${esc(s)}" ${s === j.status ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
      </div>`;
    el.appendChild(card);
  }

  el.querySelectorAll('.kitBtn').forEach((b) => b.addEventListener('click', () => buildKit(b.dataset.id)));
  el.querySelectorAll('.statusSel').forEach((s) => s.addEventListener('change', () => setStatus(s.dataset.id, s.value)));
}

async function setStatus(id, status) {
  await api(`/api/jobs/${id}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  await reload();
}

async function buildKit(id) {
  const { kit, outDir } = await api(`/api/jobs/${id}/kit`, { method: 'POST' });
  const pane = $('#kit-panel');
  pane.classList.remove('hidden');
  $('#kit-content').innerHTML = `
    <p class="muted">written to <code>${esc(outDir)}</code></p>
    <p class="warn">DRAFTS. Review every claim. [NEEDS INPUT] = only you can fill. Nothing is submitted. Nothing invented.</p>
    ${kit.profileGaps.length ? `<p class="warn">profile gaps: ${esc(kit.profileGaps.join(', '))}</p>` : ''}
    <h3>Cover letter (draft)</h3><pre>${esc(kit.coverLetter.text)}</pre>
    <h3>Browser prefill bookmarklet</h3>
    <p class="muted">Create a bookmark named “Prefill job app”; paste this as the URL. Open the application page; click it; REVIEW; you submit. It never submits, never fills files, never fills voluntary self-ID, sends nothing anywhere.</p>
    <textarea readonly id="bookmarklet" rows="4">${esc(kit.prefill.bookmarklet)}</textarea>
    <button id="copyBtn">copy bookmarklet</button>
    <h3>Questions (${kit.questions.length})</h3>
    ${kit.questions.map((q) => `<div class="q"><b>${esc(q.question)}</b>${q.required ? ' <i>(required)</i>' : ''}${q.sensitive ? ' <i>(voluntary/EEO)</i>' : ''}<pre>${esc(q.answer)}</pre></div>`).join('')}
  `;
  $('#copyBtn').addEventListener('click', () => navigator.clipboard.writeText(kit.prefill.bookmarklet));
  pane.scrollIntoView({ behavior: 'smooth' });
  await reload();
}

function salaryStr(s) {
  const fmt = (n) => (n == null ? '?' : (n >= 1000 ? Math.round(n / 1000) + 'k' : n));
  return `${s.currency || ''} ${fmt(s.min)}–${fmt(s.max)} ${s.period || ''}`.trim();
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

init().catch((e) => {
  document.body.innerHTML = '<pre>error: ' + esc(e.message) + '</pre>';
});
