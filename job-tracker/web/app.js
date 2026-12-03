// Minimal local UI. Talks only to 127.0.0.1. No external calls.
const $ = (s) => document.querySelector(s);
let STATUSES = [], JOBS = [];

async function api(path, opts) { const res = await fetch(path, opts); if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText); return res.json(); }

async function init() {
  STATUSES = await api('/api/statuses');
  const sel = $('#statusFilter');
  for (const s of STATUSES) { const o = document.createElement('option'); o.value = s; o.textContent = s; sel.appendChild(o); }
  sel.addEventListener('change', renderJobs); $('#query').addEventListener('input', renderJobs);
  $('#crawl').addEventListener('click', crawl); $('#refresh').addEventListener('click', reload);
  $('#companyForm').addEventListener('submit', addCompany); $('#closeKit').addEventListener('click', () => { $('#kitPane').hidden = true; });
  await reload();
}

async function reload() { JOBS = await api('/api/jobs'); renderJobs(); }

async function crawl() {
  const btn = $('#crawl'); btn.disabled = true; $('#crawlStatus').textContent = 'crawling…';
  try { const s = await api('/api/crawl', { method: 'POST' }); $('#crawlStatus').textContent = `+${s.added} new · ${s.updated} updated · ${s.duplicates} dup · ${s.errors.length} source errors`; await reload(); }
  catch (e) { $('#crawlStatus').textContent = 'error: ' + e.message; } btn.disabled = false;
}

async function addCompany(ev) { ev.preventDefault(); await api('/api/add-company', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ats: $('#ats').value, token: $('#token').value.trim() }) }); $('#token').value = ''; }

function renderJobs() {
  const status = $('#statusFilter').value; const q = $('#query').value.toLowerCase();
  const list = JOBS.filter((j) => (!status || j.status === status) && (!q || (j.title + j.company + j.location + j.description).toLowerCase().includes(q)));
  const el = $('#jobList'); el.innerHTML = '';
  if (!list.length) { el.innerHTML = '<p class="muted">No jobs yet. Add companies and press “Crawl sources now”.</p>'; return; }
  for (const j of list) {
    const card = document.createElement('div'); card.className = 'job';
    card.innerHTML = `
      <div class="jobHead">
        <div><b>${esc(j.title)}</b> <span class="muted">@ ${esc(j.company)}</span>
        <div class="muted">${esc(j.location || 'loc?')} · ${esc(j.source)} · ${j.remote === true ? 'remote' : j.remote === false ? 'onsite/hybrid' : 'remote?'}${j.salary ? ' · ' + esc(salaryStr(j.salary)) : ''}</div></div>
        <span class="badge">${esc(j.status)}</span>
      </div>
      <div class="jobActions">
        <a class="btn" href="${esc(j.applyUrl)}" target="_blank" rel="noopener noreferrer">open posting ↗</a>
        <button data-id="${j.id}" class="kitBtn">build kit</button>
        <select data-id="${j.id}" class="statusSel">${STATUSES.map((s) => `<option ${s === j.status ? 'selected' : ''}>${s}</option>`).join('')}</select>
      </div>`;
    el.appendChild(card);
  }
  el.querySelectorAll('.kitBtn').forEach((b) => b.addEventListener('click', () => buildKit(b.dataset.id)));
  el.querySelectorAll('.statusSel').forEach((s) => s.addEventListener('change', () => setStatus(s.dataset.id, s.value)));
}

async function setStatus(id, status) { await api(`/api/jobs/${id}/status`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) }); await reload(); }

async function buildKit(id) {
  const { kit, outDir } = await api(`/api/jobs/${id}/kit`, { method: 'POST' });
  const pane = $('#kitPane'); pane.hidden = false;
  $('#kitContent').innerHTML = `
    <p class="muted">written to <code>${esc(outDir)}</code></p>
    <p class="warn">DRAFTS. Review every claim. [NEEDS INPUT] = only you can fill. Nothing is submitted. Nothing invented.</p>
    ${kit.profileGaps.length ? `<p class="warn">profile gaps: ${esc(kit.profileGaps.join(', '))}</p>` : ''}
    <h3>Cover letter (draft)</h3><pre>${esc(kit.coverLetter.text)}</pre>
    <h3>Browser prefill bookmarklet</h3>
    <p class="muted">Create a bookmark named “Prefill job app”; paste this as the URL. Open the application page; click it; REVIEW; you submit. It never submits, never fills files, never fills voluntary self-ID, sends nothing anywhere.</p>
    <textarea readonly id="bookmarklet" rows="4">${esc(kit.prefill.bookmarklet)}</textarea>
    <button id="copyBtn">copy bookmarklet</button>
    <h3>Questions (${kit.questions.length})</h3>
    ${kit.questions.map((q) => `<div class="q"><b>${esc(q.question)}</b>${q.required ? ' <i>(required)</i>' : ''}${q.sensitive ? ' <i>(voluntary/EEO)</i>' : ''}<pre>${esc(q.answer)}</pre></div>`).join('')}`;
  $('#copyBtn').addEventListener('click', () => navigator.clipboard.writeText(kit.prefill.bookmarklet));
  pane.scrollIntoView({ behavior: 'smooth' }); await reload();
}

function salaryStr(s) { const fmt = (n) => (n == null ? '?' : (n >= 1000 ? Math.round(n / 1000) + 'k' : n)); return `${s.currency || ''} ${fmt(s.min)}–${fmt(s.max)} ${s.period || ''}`.trim(); }
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

init().catch((e) => { document.body.innerHTML = '<pre>error: ' + esc(e.message) + '</pre>'; });
