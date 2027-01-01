'use strict';
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const link = u => /^https?:\/\//.test(u || '') ? esc(u) : '#';
const ICON = {
  good: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 1h22v22H1z" fill="#1b45d7"/><path d="m7 12.5 3.3 3.3L17 9" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  bad: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 1h22v22H1z" fill="#d9301a"/><path d="m8.5 8.5 7 7m0-7-7 7" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></svg>',
  warn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 1h22v22H1z" fill="#a86400"/><path d="M12 6.8v6.4m0 3.6v.2" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>',
  info: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 1h22v22H1z" fill="#121314"/><path d="M12 11v6m0-9.6v.2" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>',
};
const MODES = {
  claim: { label: 'Claim to check', place: 'Type or paste a claim, such as “We cut water use by 40%”', go: 'Check claim' },
  source: { label: 'Link or DOI to check', place: 'Paste a link to an article, or a paper’s DOI', go: 'Check source' },
  research: { label: 'Question to research', place: 'Ask a question, such as “Does a four-day work week improve productivity?”', go: 'Find evidence' },
};
const SOURCES = [['A retracted study', '10.1016/S0140-6736(97)11096-0'], ['A Wikipedia page', 'https://en.wikipedia.org/wiki/Four-day_workweek']];
const KINDS = { doc: 'Document', page: 'Web page', paper: 'Paper' };
let config = { reader: 'Mistral', questions: [] }, samples = {}, mode = 'claim', view = 'check', last = null, run = 0, before = null, filter = '', text = { claim: '', source: '', research: '' };

/* ---- projects, kept in this browser only ---- */
const STORE = 'sourcerabbit.v1';
let all = [], openId = '';
const P = () => all.find(p => p.id === openId);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function save() { try { localStorage.setItem(STORE, JSON.stringify({ all, openId })); } catch { try { for (const p of all) p.checks = p.checks.slice(0, 5); localStorage.setItem(STORE, JSON.stringify({ all, openId })); } catch { toast('This browser could not save your project'); } } }
function blank(name) { return { id: uid(), name, made: Date.now(), sources: [], checks: [], stage: '', sample: '' }; }
function fromSample(k) {
  const s = samples[k];
  return { ...blank(s.name), id: 'sample-' + k, sample: k, stage: s.editions[0] || '', sources: s.docs.map(d => ({ id: d.id, kind: 'doc', title: d.title, text: d.text, at: d.at, on: true, added: Date.now(), role: '', note: '' })) };
}
function load() {
  try { const d = JSON.parse(localStorage.getItem(STORE)); if (Array.isArray(d?.all)) { all = d.all; openId = d.openId; } } catch { /* start fresh */ }
  for (const k of Object.keys(samples)) { const old = all.find(p => p.id === 'sample-' + k); if (!old) all.push(fromSample(k)); }
  if (!all.some(p => !p.sample)) all.unshift(blank('My first project'));
  if (!P()) openId = all[0].id;
}
const ready = () => P().sources.filter(s => !P().stage || !s.at || s.at <= P().stage);
const usable = () => ready().filter(s => s.on && s.text);
const altered = () => { const s = samples[P().sample]; return usable().some(d => !s?.docs.some(x => x.id === d.id && x.text === d.text && x.title === d.title)); };
const nextId = () => { let n = 1; while (P().sources.some(d => d.id === 'D' + n)) n++; return 'D' + n; };
function addSource(s) {
  const p = P();
  if (s.url && p.sources.some(x => x.url === s.url)) { toast('Already in your sources'); return false; }
  const long = (s.text || '').length > 4000;
  p.sources.push({ id: nextId(), kind: 'doc', at: '', on: true, added: Date.now(), role: '', note: '', ...s, title: (s.title || 'Untitled').slice(0, 80), text: (s.text || '').slice(0, 4000) });
  if (long) toast('Long text was cut to 4,000 characters');
  save(); return true;
}

/* ---- the visitor's own AI. Kept in this tab only: not in projects, not in localStorage, never shown again. ---- */
const AI = { openai: ['OpenAI (ChatGPT models)', 'https://platform.openai.com/api-keys'], anthropic: ['Anthropic (Claude)', 'https://platform.claude.com/settings/keys'], gemini: ['Google Gemini', 'https://aistudio.google.com/apikey'], mistral: ['Mistral', 'https://console.mistral.ai/api-keys'], groq: ['Groq', 'https://console.groq.com/keys'], openrouter: ['OpenRouter (most models)', 'https://openrouter.ai/settings/keys'] };
let ai = null; try { ai = JSON.parse(sessionStorage.getItem('sr-ai')); } catch { /* storage blocked */ }
function setAI(next) { ai = next; try { next ? sessionStorage.setItem('sr-ai', JSON.stringify(next)) : sessionStorage.removeItem('sr-ai'); } catch { /* kept in memory */ } drawAI(); drawInput(); }
function drawAI() { $('aiButton').textContent = ai ? `Using your ${ai.name} key` : 'Use your own AI key'; }
const aiHeaders = x => ({ 'X-AI-Key': x.key, 'X-AI-Provider': x.provider, 'X-AI-Model': x.model || '' });
const savedCase = b => { const s = samples[P().sample]; return !!s && !altered() && [s.headline, ...s.try].includes(b.headline); };
const needsAI = (path, b) => ai && (path === '/api/summary' || path === '/api/investigate' && !savedCase(b));
function aiDialog(provider = ai?.provider || 'openai') {
  const box = document.createElement('dialog'); box.className = 'ai';
  box.innerHTML = `<form method="dialog" autocomplete="off"><h2>Use your own AI key</h2><p>Your key stays in this browser tab. It travels with each check through our server to the AI company you choose. We never save it, and it is gone when you close the tab.</p>
<label for="ap">AI company</label><select id="ap">${Object.entries(AI).map(([k, [n]]) => `<option value="${k}" ${k === provider ? 'selected' : ''}>${n}</option>`).join('')}</select>
<div id="aOne"><label for="ak">API key</label><input id="ak" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="400" placeholder="Paste your key"><p class="hint"><a id="al" target="_blank" rel="noopener noreferrer"></a>. Use a separate key with a low spending limit, so you can delete it any time.</p></div>
<div id="aTwo" hidden><label for="am">Model</label><select id="am"></select></div>
<p class="bad" id="ae" role="alert"></p>
<div class="row">${ai ? '<button type="button" class="btn left" id="ar">Remove my key</button>' : '<button type="button" class="btn left" id="ao">Sign in with OpenRouter</button>'}<button type="button" class="btn" id="dc">Cancel</button><button class="btn main" id="ag">Connect</button></div>
<p class="hint">A ChatGPT Plus or Claude Pro plan is not an API key, and no website should ask for that login. <a href="https://github.com/whyparamvir/SourceRabbit#use-your-own-ai" target="_blank" rel="noopener noreferrer">Use a Claude plan on your own computer</a>.</p></form>`;
  document.body.append(box); box.showModal();
  let found = null; const q = id => box.querySelector('#' + id), sync = () => { const a = AI[q('ap').value]; q('al').href = a[1]; q('al').textContent = `Get a key from ${a[0].split(' (')[0]}`; };
  const showModels = (d, now) => { found = d; q('am').replaceChildren(...d.models.map(m => new Option(m, m, false, m === (now || d.model)))); q('aOne').hidden = true; q('aTwo').hidden = false; q('ap').disabled = true; const so = q('ao'); if (so) so.hidden = true; q('ag').textContent = 'Use this model'; q('am').focus(); };
  sync(); q('ap').onchange = sync; q('ak').focus();
  box.onclose = () => box.remove(); q('dc').onclick = () => box.close();
  if (ai) q('ar').onclick = () => { setAI(null); box.close(); toast('Your key was removed'); }; else q('ao').onclick = signIn;
  const connect = async (provider, key) => { q('ae').textContent = ''; q('ag').disabled = true; q('ag').textContent = 'Checking…';
    try { showModels({ ...await send('/api/ai/models', {}, aiHeaders({ key, provider })), key }); } catch (e) { q('ae').textContent = e.message + '.'; q('ag').textContent = 'Connect'; } q('ag').disabled = false; };
  box.querySelector('form').onsubmit = e => { e.preventDefault();
    if (found) { setAI({ provider: found.provider, name: found.name, key: found.key, model: q('am').value }); q('ak').value = ''; box.close(); toast(`Connected to ${ai.name}`); return; }
    const key = q('ak').value.trim(); if (!key) return q('ak').focus(); connect(q('ap').value, key); };
  return { connect: (p, k) => { q('ap').value = p; sync(); return connect(p, k); } };
}
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function signIn() {  // OpenRouter's official sign-in: the visitor approves there and gets a key they can revoke
  const verifier = b64(crypto.getRandomValues(new Uint8Array(48))), digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  try { sessionStorage.setItem('sr-verify', verifier); } catch { return toast('This browser blocks sign-in. Paste a key instead'); }
  location.href = 'https://openrouter.ai/auth?' + new URLSearchParams({ callback_url: location.origin + '/', code_challenge: b64(new Uint8Array(digest)), code_challenge_method: 'S256' });
}
async function finishSignIn() {
  const code = new URLSearchParams(location.search).get('code'); if (!code) return;
  history.replaceState(null, '', '/'); let verifier = ''; try { verifier = sessionStorage.getItem('sr-verify') || ''; sessionStorage.removeItem('sr-verify'); } catch { /* nothing saved */ }
  if (!verifier) return;  // not a sign-in this tab started
  try { const { key } = await send('/api/ai/openrouter', { code, verifier }); aiDialog('openrouter').connect('openrouter', key); } catch (e) { toast(e.message); }
}
const post = (path, body) => send(path, body, needsAI(path, body) ? aiHeaders(ai) : {});
async function send(path, body, extra = {}) {
  let res;
  try { res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...extra }, body: JSON.stringify(body) }); }
  catch { throw new Error('The site did not answer. Check your connection and try again'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(typeof data.detail === 'string' ? data.detail : 'Something went wrong. Try again'), { status: res.status });
  return data;
}
let toasting; function toast(t) { $('toast').textContent = t; clearTimeout(toasting); toasting = setTimeout(() => $('toast').textContent = '', 2600); }
async function copy(t, done = 'Copied') { try { await navigator.clipboard.writeText(t); toast(done); } catch { toast('Copying is blocked here. Select the text instead'); } }

/* ---- layout ---- */
const when = t => { const d = new Date(t), today = new Date().toDateString() === d.toDateString(); return today ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString([], { day: 'numeric', month: 'short' }); };
function drawSide() {
  const item = p => `<li><button type="button" data-open="${p.id}" ${p.id === openId ? 'aria-current="page"' : ''}><b>${esc(p.name)}</b><small>${p.sources.length} source${p.sources.length === 1 ? '' : 's'}${p.checks.length ? `, ${p.checks.length} check${p.checks.length === 1 ? '' : 's'}` : ''}</small></button></li>`;
  $('mine').innerHTML = all.filter(p => !p.sample).map(item).join('');
  $('examples').innerHTML = all.filter(p => p.sample).map(item).join('');
}
function drawHead() {
  const p = P();
  $('projectName').textContent = p.name;
  $('projectTools').innerHTML = p.sample ? '<button type="button" class="quiet" data-reset>Reset example</button>' : '<button type="button" class="quiet" data-rename>Rename</button><button type="button" class="quiet" data-delete>Delete</button>';
  $('v-sources').textContent = `Sources (${p.sources.length})`; $('v-history').textContent = `History (${p.checks.length})`;
  for (const v of ['check', 'sources', 'history']) { $('v-' + v).setAttribute('aria-selected', v === view); $('v-' + v).tabIndex = v === view ? 0 : -1; $('p-' + v).hidden = v !== view; }
  document.title = p.name + ' · SourceRabbit';
}
function draw() { drawSide(); drawHead(); if (view === 'check') drawInput(); if (view === 'sources') drawSources(); if (view === 'history') drawHistory(); }
function show(v) { view = v; draw(); }
function openProject(id) { openId = id; view = 'check'; before = null; text = { claim: '', source: '', research: '' }; filter = ''; $('side').classList.remove('open'); clear(); const s = samples[P().sample]; mode = 'claim'; if (s) text.claim = s.headline; setMode('claim'); save(); draw(); if (s) go(); scrollTo(0, 0); }

/* ---- check view ---- */
function setMode(next, value) {
  mode = next; if (value !== undefined) text[mode] = value;
  const m = MODES[mode];
  for (const b of document.querySelectorAll('[data-mode]')) { const on = b.dataset.mode === mode; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; }
  $('result').setAttribute('aria-labelledby', 't-' + mode);
  $('text').value = text[mode]; $('text').placeholder = m.place; $('textLabel').textContent = m.label;
  clear(); drawInput();
}
function clear() { run++; last = null; $('result').innerHTML = ''; $('result').classList.remove('busy'); $('go').disabled = false; $('go').textContent = MODES[mode].go; }
function drawInput() {
  const p = P(), s = samples[p.sample], fresh = !p.sources.length && !p.checks.length;
  $('welcome').hidden = !fresh || !!last;
  const pill = (t, v, k) => `<button type="button" class="pill" data-${k}="${esc(v)}">${esc(t)}</button>`;
  const now = $('text').value;
  $('tries').innerHTML = mode === 'claim'
    ? s ? `<details class="alt"><summary>Try another wording</summary>${[s.headline, ...s.try].filter(h => h !== now).map(h => pill(h, h, 'run')).join('')}</details>` : fresh ? 'See a finished example: ' + Object.entries(samples).map(([k, x]) => pill(x.button, 'sample-' + k, 'open')).join('') : ''
    : fresh || !now ? 'Try: ' + (mode === 'source' ? SOURCES.map(([t, v]) => pill(t, v, 'run')) : config.questions.map(q => pill(q, q, 'run'))).join('') : '';
  const use = usable(), text = ready();
  $('basis').innerHTML = mode !== 'claim' ? '' : text.length
    ? `<span>Checking against <b>${use.length} of ${p.sources.length} sources</b></span><button type="button" class="quiet" data-view="sources">Choose sources</button><button type="button" class="quiet" data-add>Add a source</button>`
    : `<div class="drop" id="drop"><b>What is the claim based on?</b><br>Add the reports, tables or records behind it. You can drop text or CSV files here.<div class="tools mid"><button type="button" class="btn" data-add>Paste text</button><button type="button" class="btn" data-pick>Choose files</button></div></div>`;
  $('hint').textContent = { claim: !use.length ? '' : altered() ? (ai ? `${ai.name} will read your sources with your key. We store neither.` : `${config.reader} will read your sources. We do not store them.`) : 'Fictional example. The AI readings were saved earlier.', source: 'Pages are read by Firecrawl. Papers are looked up in Crossref and OpenAlex.', research: 'Searches published papers in OpenAlex or Crossref.' }[mode];
  $('stages').innerHTML = mode === 'claim' && s?.editions.length ? `<div class="stages"><p>Pick a time to see the answer change as records arrive.</p><div class="steps">${s.editions.map((t, i) => `<button type="button" data-stage="${t}" aria-pressed="${t === p.stage}"><b>${t}</b>${['First draft', 'West’s log arrives', 'West corrects it'][i]}</button>`).join('')}</div></div>` : '';
}

/* ---- sources view: one library, grouped by what each source turned out to be ---- */
const GROUPS = [
  ['record', 'Original records', 'They contain first-hand figures, so they count as evidence.'],
  ['repeat', 'Reports that repeat a figure', 'They pass on someone else’s number. They add no evidence of their own.'],
  ['paper', 'Papers', 'Published research you saved.'],
  ['page', 'Web pages', ''],
  ['other', 'Background', 'Useful context without figures of its own.'],
  ['new', 'Not checked yet', 'Run a claim check to sort these.'],
  ['later', 'Arrives later', 'Not available yet at this point in the example.'],
];
const groupOf = s => P().stage && s.at && s.at > P().stage ? 'later' : s.role || (s.kind === 'doc' ? 'new' : s.kind);
function drawSources() {
  const p = P(), q = filter.toLowerCase(), list = p.sources.filter(s => !q || (s.title + ' ' + s.text + ' ' + (s.url || '')).toLowerCase().includes(q));
  const row = s => `<li class="${s.on ? '' : 'off'}"><input type="checkbox" data-on="${s.id}" ${s.on ? 'checked' : ''} ${s.text ? '' : 'disabled'} aria-label="Use ${esc(s.title)} in claim checks"><button type="button" class="name" data-edit="${s.id}"><b>${esc(s.title)}</b><small>${[KINDS[s.kind], s.note, 'added ' + when(s.added)].filter(Boolean).map(esc).join(' · ')}</small></button><button type="button" class="quiet" data-drop="${s.id}" aria-label="Remove ${esc(s.title)}">Remove</button></li>`;
  $('sourceList').innerHTML = !p.sources.length
    ? '<div class="empty"><h2>No sources yet</h2><p>Add the documents behind a claim, or save papers and pages you find. They stay together in this project.</p></div>'
    : GROUPS.map(([g, title, about]) => { const items = list.filter(s => groupOf(s) === g); return items.length ? `<section class="group"><h2>${title} <span>${items.length}</span></h2>${about ? `<p>${about}</p>` : ''}<ul class="lib">${items.map(row).join('')}</ul></section>` : ''; }).join('') || '<div class="empty"><p>Nothing matches that search.</p></div>';
  $('libTools').hidden = !p.sources.length;
}
function editSource(id) {
  const s = P().sources.find(x => x.id === id) || { title: '', text: '', kind: 'doc' }, box = document.createElement('dialog');
  box.innerHTML = `<form method="dialog"><h2>${id ? KINDS[s.kind] : 'Add a source'}</h2><label for="dt">Name</label><input id="dt" maxlength="80" placeholder="For example, Water meter log" value="${esc(s.title)}">${s.url ? `<p class="hint"><a href="${link(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.url)}</a></p>` : ''}<label for="dx">Text</label><textarea id="dx" maxlength="4000" placeholder="Paste the text or table">${esc(s.text)}</textarea><div class="row">${id ? '' : '<button type="button" class="btn left" data-pick>Choose files instead</button>'}<button type="button" class="btn" id="dc">Cancel</button><button class="btn main">${id ? 'Save' : 'Add'}</button></div></form>`;
  document.body.append(box); box.showModal(); (id ? $('dx') : $('dt')).focus();
  box.onclose = () => box.remove(); $('dc').onclick = () => box.close();
  box.querySelector('form').onsubmit = e => {
    e.preventDefault(); const t = $('dx').value.trim(); if (!t) return $('dx').focus();
    if (id) { if (s.text !== t) { s.role = ''; s.note = ''; } s.title = $('dt').value.trim() || 'Untitled'; s.text = t; save(); } else addSource({ title: $('dt').value.trim(), text: t });
    box.close(); draw();
  };
}
async function addFiles(files) {
  for (const f of files) { if (f.size > 400000 || !/\.(txt|md|csv|tsv)$/i.test(f.name)) { toast(`${f.name} was skipped. Use text or CSV files`); continue; } addSource({ title: f.name.replace(/\.\w+$/, ''), text: await f.text() }); }
  document.querySelector('dialog')?.close(); draw();
}
function sortSources(r) {  // remember what the check learned about each source
  const names = r.lineage?.titles || {}, origin = {};
  for (const g of r.lineage?.origins || []) for (const p of g.paths) origin[p[0]] = g.origin;
  for (const s of usable()) {
    const mine = r.readings.filter(x => x.doc === s.id), old = mine.filter(x => x.retired);
    if (mine.length) { s.role = 'record'; s.note = old.length ? `${old.length === mine.length ? 'replaced' : 'partly replaced'} by ${names[old[0].retired] || old[0].retired}` : `${mine.length} reading${mine.length > 1 ? 's' : ''}`; }
    else if (origin[s.id]) { s.role = 'repeat'; s.note = 'repeats ' + (names[origin[s.id]] || origin[s.id]); }
    else if (Object.values(origin).includes(s.id) || r.lineage?.unstated.includes(s.id)) { s.role = 'repeat'; s.note = Object.values(origin).includes(s.id) ? 'where the figure started' : 'names no source'; }
    else { s.role = s.kind === 'doc' ? 'other' : s.kind; s.note = ''; }
  }
}

/* ---- history view ---- */
const MODE_NAME = { claim: 'Claim', source: 'Source', research: 'Research' };
function drawHistory() {
  const c = P().checks;
  $('historyList').innerHTML = c.length ? `<ul class="lib hist">${c.map(x => `<li><span class="dot ${x.tone}"></span><button type="button" class="name" data-again="${x.id}"><b>${esc(x.text)}</b><small>${[MODE_NAME[x.mode], x.label, x.stage, when(x.when)].filter(Boolean).map(esc).join(' · ')}</small></button><button type="button" class="quiet" data-forget="${x.id}" aria-label="Remove this check">Remove</button></li>`).join('')}</ul>` : '<div class="empty"><h2>No checks yet</h2><p>Everything you check in this project is listed here, so you can come back to it.</p></div>';
  $('histTools').hidden = !c.length;
}
function remember(m, value, d) {
  const box = document.querySelector('#result .verdict'), p = P();
  const label = m === 'research' ? `${d.papers.length} papers` : box?.querySelector('b').textContent || '', tone = m === 'research' ? 'info' : (box?.className.match(/is-(\w+)/) || [])[1] || 'info';
  p.checks = p.checks.filter(x => !(x.mode === m && x.text === value && x.stage === (m === 'claim' ? p.stage : '')));
  p.checks.unshift({ id: uid(), mode: m, text: value, when: Date.now(), label, tone, stage: m === 'claim' ? p.stage : '', data: d });
  p.checks = p.checks.slice(0, 40); save(); drawSide(); drawHead();
}
function reopen(id) {
  const c = P().checks.find(x => x.id === id); if (!c) return;
  if (c.stage) P().stage = c.stage;
  view = 'check'; setMode(c.mode, c.text); last = c.data; draw(); render(c.mode, c.data); scrollTo(0, 0);
}

/* ---- results ---- */
const part = (title, html) => html ? `<section class="part"><h3>${title}</h3>${html}</section>` : '';
// Mark the claim up the way an editor would: strike a wrong figure, circle an unproven one, underline a sound one.
function proof(r) {
  const t = r.headline, c = r.claim, one = r.range?.rows.length === 1 ? r.range.rows[0] : null, m = t.match(/\d+(?:\.\d+)?\s*(?:%|per ?cent)/i);
  const cut = m && [esc(t.slice(0, m.index)), esc(m[0]), esc(t.slice(m.index + m[0].length))];
  const real = one && one.low === one.high ? one.low : null, same = real !== null && (c.direction === 'down' ? real < 0 : real > 0);
  let text = esc(t), note = '';
  if (r.status === 'supported') text = `<q>${esc(t)}</q>`;
  else if (r.status === 'contradicted' && cut && same) text = `${cut[0]}<span class="fix"><del>${cut[1]}</del><ins>${change(real).slice(1)}</ins></span>${cut[2]}`;
  else if (r.status === 'contradicted') { text = cut ? `${cut[0]}<del>${cut[1]}</del>${cut[2]}` : `<del class="all">${esc(t)}</del>`; note = real !== null ? (real === 0 ? 'no change at all' : `it ${real < 0 ? 'fell' : 'rose'} ${change(real).slice(1)}`) : 'not what the records show'; }
  else if (r.status === 'unknown') { text = cut ? `${cut[0]}<u>${cut[1]}</u>${cut[2]}` : esc(t); const who = [...new Set(r.request.map(x => x.text.split(',')[0]))]; note = who.length && who.length < 3 ? `ask for ${who.join(' and ')}’s readings` : 'who measured this?'; }
  return `<h2 class="proof">${text}</h2>${note ? `<span class="pen">${esc(note)}</span>` : ''}`;
}
const more = (title, html) => html ? `<details class="more"><summary>${title}</summary><div>${html}</div></details>` : '';
const verdict = (tone, label, text, extra = '') => `<section class="verdict is-${tone}">${ICON[tone]}<div><b>${esc(label)}</b><h2>${esc(text)}</h2>${extra}</div></section>`;
const flags = list => `<ul class="flags">${list.map(f => `<li>${ICON[f.level]}<span>${esc(f.text)}</span></li>`).join('')}</ul>`;
const change = p => p === null ? 'no upper limit' : p === 0 ? 'no change' : (p > 0 ? '+' : '−') + Math.abs(p).toLocaleString('en-US', { maximumFractionDigits: 1 }) + '%';
function axis(r, c) {
  const values = [...r.rows.flatMap(x => [x.low, x.high]), ...r.claim].filter(v => v !== null);
  const cap = Math.max(40, ...values.map(v => v * 1.25)), at = v => Math.max(0, Math.min(100, 100 * ((v ?? cap) + 100) / (cap + 100)));
  const bare = c.op === 'eq' || c.op === 'exact', mid = bare ? (c.direction === 'down' ? -1 : 1) * Number(c.percent) : null;
  return r.rows.map(x => {
    const a = at(x.low), b = at(x.high), from = bare ? at(mid) : at(r.claim[0]), width = bare ? 0 : at(r.claim[1]) - from, point = x.low === x.high;
    return `${r.rows.length > 1 ? `<b>${esc(x.label)}</b>` : ''}<div class="axis" role="img" aria-label="Possible change: ${change(x.low)}${point ? '' : ' to ' + change(x.high)}. The claim needs ${bare ? change(mid) : change(r.claim[0]) + ' to ' + change(r.claim[1])}."><div class="base"></div><div class="aim" data-l="${from}" data-w="${width}"></div><div class="span ${x.high === null ? 'open-r' : ''}${point ? ' point' : ''}" data-l="${a}" data-w="${b - a}"></div><span class="tag2" data-l="${Math.max(14, Math.min(86, from + width / 2))}">The claim</span><span class="tick ${a < 12 ? 'from' : a > 88 || (!point && b - a < 24) ? 'upto' : ''}" data-l="${a}">${change(x.low)}</span>${point ? '' : `<span class="tick ${b > 88 ? 'upto' : b - a < 24 ? 'from' : ''}" data-l="${b}">${change(x.high)}</span>`}</div>`;
  }).join('');
}
function place() {
  for (const n of document.querySelectorAll('#result [data-l]')) { n.style.left = n.dataset.l + '%'; if (n.dataset.w) n.style.width = n.dataset.w + '%'; }
  const band = document.querySelector('#result .span');
  if (!band) return;
  if (before) { [band.style.left, band.style.width] = before; band.getBoundingClientRect(); band.style.left = band.dataset.l + '%'; band.style.width = band.dataset.w + '%'; }
  before = [band.dataset.l + '%', band.dataset.w + '%'];
}
const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
function trail(r) {
  const l = r.lineage; if (!l) return '';
  const name = i => esc(l.titles[i] || i);
  return l.origins.map(g => { const n = g.paths.length; return part(`${COUNT[n] || n} ${n > 1 ? 'reports' : 'report'}, one origin`, `<p>${n > 1 ? `They all lead back to ${name(g.origin)}, so they count as one source.` : `It leads back to ${name(g.origin)}.`}</p><div class="trail"><ul>${g.paths.map(p => `<li>${name(p[0])}${p.length > 2 ? `<span>through ${p.slice(1, -1).map(name).join(', ')}</span>` : ''}</li>`).join('')}</ul><div class="origin"><b>${name(g.origin)}</b><p>${g.measures ? 'This is an original measurement.' : 'It makes the claim but contains no measurements.'}</p>${g.fact ? `<p class="fact">${esc(g.fact)}.${g.from.length ? ` We worked this out from ${g.from.map(name).join(' and ')}.` : ''}</p>` : ''}</div></div>`); }).join('') + (l.unstated.length ? `<p class="hint">These repeat a figure without naming a source: ${l.unstated.map(name).join(', ')}.</p>` : '');
}
// The working behind the verdict: what was read, the ledger it built, and the test code ran on it.
function engine(r) {
  if (!r.claim.valid || !r.readings.length) return '';
  const live = r.readings.filter(x => !x.retired), title = id => r.lineage?.titles[id] || id, t = r.things, read = Object.keys(r.lineage?.titles || {}).length;
  const count = (n, text) => `<div><b>${n}</b>${text}</div>`, records = new Set(r.readings.map(x => x.doc)).size;
  const amount = x => `${{ at_most: '≤ ', at_least: '≥ ' }[x.relation] || ''}${Number(x.value).toLocaleString('en-US')} ${esc(x.unit)}`;
  const cell = (site, kind, period) => { const all = r.readings.filter(x => x.site === site && x.kind === kind && x.period === period);
    return `<td>${all.sort((a, b) => !!b.retired - !!a.retired).map(x => x.retired ? `<s>${amount(x)}</s>` : `<b>${amount(x)}</b><small>${esc(title(x.doc))}</small>`).join('') || '<em>Not known</em><small>treated as 0 to any amount</small>'}</td>`; };
  const ledger = r.sites.flatMap(s => [['use', t.resource], ['output', t.product]].map(([k, name]) => `<tr><th scope="row">${esc(s)}<small>${esc(name)}</small></th>${cell(s, k, 1)}${cell(s, k, 2)}</tr>`)).join('');
  const [lo, hi] = r.range?.claim || [], show = (a, b) => a === b ? change(a) : `${change(a)} to ${change(b)}`;
  const needs = !r.range ? '' : lo === hi ? change(lo) : lo === -100 ? 'any fall' + (hi ? ` of ${change(hi).slice(1)} or more` : '') : hi === null ? 'any rise' + (lo ? ` of ${change(lo).slice(1)} or more` : '') : show(lo, hi);
  const test = r.range?.rows.length ? `<dl class="test"><dt>The claim needs</dt><dd>${needs}</dd>${r.range.rows.map(x => `<dt>The records allow${r.range.rows.length > 1 ? `, ${esc(x.label)}` : ''}</dt><dd>${show(x.low, x.high)}</dd>`).join('')}<dt>Result</dt><dd>${{ supported: 'Every possible result fits the claim', contradicted: 'No possible result fits the claim', unknown: 'Some possible results fit and some do not' }[r.status]}</dd></dl>` : '';
  const figure = r.claim.percent && new RegExp(`(?<![\\d.])${r.claim.percent.replace('.', '\\.')}\\s*(?:%|per ?cent)`, 'i'), says = figure ? ready().filter(s => figure.test(s.text)).length : 0;
  const versus = says > 1 ? `<div class="versus"><div><h4>Counting mentions</h4><p>${says} documents mention ${esc(r.claim.percent)}%, though some may mean a different measure or place. By a show of hands, the claim looks true.</p></div><div><h4>Tracing and recalculating</h4><p>Repeats add nothing. ${r.status === 'supported' ? 'The original readings confirm the claim.' : r.status === 'unknown' ? 'The original readings do not settle the claim.' : 'The original readings rule the claim out.'}</p></div></div>` : '';
  return part('How the engine decided', `<div class="counts">${count(read, 'documents read, one at a time')}${count(records, 'hold original readings')}${count(live.length, 'readings in use, digits matched to the text')}${count(r.readings.length - live.length, 'retired by a correction')}</div><div class="scroll"><table class="ledger"><thead><tr><th>Place and quantity</th><th>Period 1</th><th>Period 2</th></tr></thead><tbody>${ledger}</tbody></table></div>${test}${versus}<p class="hint">AI copied the figures and sorted the documents. Code checked the digits and did everything after that, using exact fractions.</p>`);
}
function stress(r) {  // take away one source at a time and decide again
  const x = r.stress; if (!x || x.rests.length + x.spare.length < 2) return '';
  const now = { supported: 'Backed', contradicted: 'The records say otherwise', unknown: 'Not proven yet', unclear: 'Nothing left to check' };
  const row = d => `<li><b>${esc(d.title)}</b><span>${d.status === x.status ? `Same verdict, but the result moves${d.range ? ` to ${d.range[0] === d.range[1] ? change(d.range[0]) : change(d.range[0]) + ' to ' + change(d.range[1])}` : ''}` : `The answer becomes “${now[d.status]}”`}</span></li>`;
  return part('Stress test', `<p>We removed each source in turn and decided again.</p>${x.rests.length ? `<ul class="rests">${x.rests.map(row).join('')}</ul>` : '<p><b>No single source changes this answer.</b></p>'}${x.spare.length ? `<p><b>${x.spare.length} ${x.spare.length === 1 ? 'source makes' : 'sources make'} no difference:</b> ${x.spare.map(esc).join(', ')}.${x.together > 1 ? ` Removing all ${x.together} that only repeat or comment changes nothing either.` : ''}</p>` : ''}`);
}
function shifted(r) {  // the same project, a reworded claim: say which question is now being asked
  const b = r.compared; if (!b || !r.reading) return '';
  const moved = [b.who !== r.reading.who && `who: <b>${esc(b.who)}</b> became <b>${esc(r.reading.who)}</b>`, b.what !== r.reading.what && `what: <b>${esc(b.what)}</b> became <b>${esc(r.reading.what)}</b>`].filter(Boolean);
  return moved.length ? part('The new wording asks a different question', `<p>You changed ${moved.join(', and ')}. The earlier answer does not carry over.</p>`) : '';
}
function drawClaim(r) {
  const tone = { supported: 'good', contradicted: 'bad', unknown: 'warn', unclear: 'info' }[r.status];
  const label = { supported: 'Backed by the records', contradicted: 'The records say otherwise', unknown: 'Not proven yet', unclear: r.no_figures ? 'No figures to check against' : 'We need a clearer claim' }[r.status];
  const moved = r.trace.length && r.status !== 'supported';
  const why = r.no_figures ? r.why : r.status === 'unclear' ? 'This tool checks one change at a time, such as “East used 40% less water per metre”.' : r.why;
  $('result').innerHTML = `<section class="verdict is-${tone}"><b>${esc(label)}</b>${proof(r)}<p class="why">${esc(why)}</p>${r.status === 'unclear' ? `${r.no_figures ? '' : `<p>${esc(r.why)}</p>`}<div class="tools"><button type="button" class="btn" data-research>Look for published research instead</button></div>` : r.ask_complete ? `<p>Are ${esc(r.ask_complete.sites.join(' and '))} all of the ${esc(r.ask_complete.word)}?</p><div class="tools"><button type="button" class="btn main" data-complete>Yes, that is all of them</button><button type="button" class="btn" data-add>No, add another source</button></div>` : ''}</section>` +
    (r.sentence ? `<section class="say"><h3>You can safely say</h3><p>${esc(r.sentence)}</p><button type="button" class="btn" data-copy="sentence">Copy</button></section>` : '') +
    shifted(r) +
    part('A figure was corrected', r.corrections?.length ? r.corrections.map(c => `<p>${esc(c.place)}, period ${c.period}: <s>${esc(c.old)}</s> is now <b>${esc(c.new)} ${esc(c.unit)}</b>. ${esc(c.by)} replaces ${esc(c.doc)}, however often the old figure is quoted.</p>`).join('') + (r.effect || []).map(e => `<p>${esc(e)}</p>`).join('') : '') +
    trail(r) +
    part(`What the ${esc(r.claim.percent)}% really measures`, moved ? `<p>${r.trace.map(t => esc(t.text)).join('. ')}. The claim uses that number for something else.</p>` : '') +
    part('What would settle it', r.request.length ? (r.condition ? `<p>${esc(r.condition)}</p>` : '') + `<ul class="list">${r.request.map(x => `<li>${esc(x.text)}${x.known ? ` (so far: ${esc(x.known)})` : ''}</li>`).join('')}</ul>` : '') +
    engine(r) + stress(r) +
    `<div class="extra">${(r.vouchers || []).map(v => more(`What the ${esc(v.title)} proves`, `<p>It adds no figures, so it does not change this result. In its own words:</p>${v.quotes.map(q => `<p class="quoted">“${esc(q)}”</p>`).join('')}`)).join('')}${more(r.status === 'unknown' ? 'What could still be true' : 'The claim against the records', r.range?.rows.length ? `<p>${r.status === 'unknown' ? 'The blue band is every result the records allow. The claim needs the red line.' : 'Blue is what the records show. Red is what the claim says.'}</p>` + axis(r.range, r.claim) : '')}${more('Two ways it could turn out', r.worlds ? `<p class="hint">Invented examples that fit every record. They are not estimates.</p><div class="worlds">${[['true', 'The claim is true if'], ['false', 'The claim is false if']].map(([k, t]) => `<div><b>${t}</b><ul>${r.worlds[k].readings.map(x => `<li>${esc(x)}</li>`).join('')}</ul><p>${esc(r.worlds[k].result)}</p></div>`).join('')}</div>` : '')}${more('See the sums', r.working.map(w => `<pre>${esc(w.title)}\n${w.lines.map(esc).join('\n')}</pre>`).join(''))}${more('See every reading and its source', r.readings.length ? `<div class="scroll"><table><thead><tr><th>Where</th><th>Period</th><th>Reading</th><th>Source</th></tr></thead><tbody>${r.readings.map(x => `<tr class="${x.retired ? 'old' : ''}"><td>${esc(x.site)}</td><td>${x.period}</td><td class="n">${{ at_most: '≤ ', at_least: '≥ ' }[x.relation] || ''}${Number(x.value).toLocaleString('en-US')} ${esc(x.unit)}</td><td>${esc(r.lineage?.titles[x.doc] || x.doc)}${x.retired ? ` (replaced by ${esc(r.lineage?.titles[x.retired] || x.retired)})` : x.quote ? `: “${esc(x.quote)}”` : ''}</td></tr>`).join('')}</tbody></table></div>` : '')}${more('Check these by hand', r.notes.length ? `<ul class="list">${r.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : '')}</div>` +
    '<div class="tools"><button type="button" class="quiet" data-copy="report">Copy full report</button><button type="button" class="quiet" data-print>Print or save as PDF</button></div>';
  place();
}
function paperMeta(p) { return [p.authors.length ? esc(p.authors.slice(0, 3).join(', ')) + (p.authors.length > 3 ? ' and others' : '') : '', p.year, esc(p.venue), p.cited ? `cited ${p.cited.toLocaleString('en-US')} times` : ''].filter(Boolean).join(' · '); }
const cite = p => `${p.authors.slice(0, 6).join(', ')}${p.authors.length > 6 ? ' et al.' : ''} (${p.year || 'n.d.'}). ${p.title}. ${p.venue ? p.venue + '. ' : ''}${p.doi ? 'https://doi.org/' + p.doi : p.url}`;
function drawSummary(s, papers) {
  if (!s?.points?.length) return '<div class="note"><p>These abstracts do not say enough to answer the question. Read the papers below, or try different words.</p></div>';
  const title = { agree: 'Finding', differ: 'Where studies differ', limit: 'Limit' };
  return `<section class="verdict is-info brief">${ICON.info}<div><b>What these papers say</b><h2>${esc(s.answer)}</h2></div></section>` + `<section class="part"><h3>Point by point</h3><p>AI wrote these points. Each quote was matched word for word with the paper’s abstract, so you can compare them.</p><div class="points">${s.points.map(p => `<div class="point"><span class="kind ${p.kind}">${title[p.kind]}</span><p>${esc(p.text)}</p>${p.sources.map(q => { const a = papers.find(x => x.n === q.n); return `<q>“${esc(q.quote)}” <a href="#p${q.n}">${esc((a?.authors[0] || 'Paper').split(' ').pop())} ${a?.year || ''} [${q.n}]</a></q>`; }).join('')}</div>`).join('')}</div></section>`;
}
function drawResearch(d) {
  const f = d.facts, n = d.papers.length;
  if (!n) { $('result').innerHTML = '<div class="note"><p>No papers matched. Try fewer or simpler words.</p></div>'; return; }
  $('result').innerHTML = `<div id="summary">${d.summary ? drawSummary(d.summary, d.papers) : `<div class="note"><p><b>Want the short version?</b> AI can summarise these abstracts, quoting each one.</p><div class="tools"><button type="button" class="btn main" data-summary>Summarise with quotes</button></div></div>`}</div>
    <section class="part"><h3>${n} papers, ${f.first} to ${f.last}</h3><p>${[f.reviews ? `${f.reviews} review${f.reviews > 1 ? 's' : ''} of many studies` : 'No reviews of many studies among them', f.retracted ? `${f.retracted} retracted` : 'none marked as retracted'].join(', ')}. The line under each title is copied from its abstract.</p>
    <ol class="papers">${d.papers.map(p => `<li id="p${p.n}"><span class="no">${p.n}</span><div><a href="${link(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.title)}</a><p class="meta">${paperMeta(p)}</p>${p.key ? `<blockquote>“${esc(p.key)}”</blockquote>` : '<p class="meta">No abstract available.</p>'}<div class="tools">${p.retracted ? '<span class="mark bad">Retracted</span>' : ''}${p.kind === 'review' ? '<span class="mark">Review</span>' : p.kind === 'preprint' ? '<span class="mark">Preprint</span>' : ''}${p.free ? `<a class="meta" href="${link(p.free)}" target="_blank" rel="noopener noreferrer">Free copy</a>` : ''}${p.doi ? `<button type="button" class="btn" data-check="${esc(p.doi)}">Check this source</button>` : ''}<button type="button" class="btn" data-keep="${p.n}">Save to sources</button></div></div></li>`).join('')}</ol></section>
    <div class="tools"><button type="button" class="btn" data-copy="refs">Copy references</button><button type="button" class="btn" data-print>Print or save as PDF</button></div>
    <p class="hint">This is a quick scan of ${n} closely matching papers${d.saved ? `, saved on ${esc(d.saved)}` : ''}. It is not a systematic review and reads abstracts, not full papers.</p>`;
}
function drawSource(d) {
  if (d.type === 'missing') { $('result').innerHTML = verdict('warn', 'Not found', 'No public record has this DOI.', '<p>Check it for typing mistakes. A DOI that does not exist can be a sign of a made-up reference.</p>'); return; }
  const worst = ['bad', 'warn', 'good'].find(l => d.flags.some(f => f.level === l)) || 'info';
  if (d.type === 'paper') {
    const p = d.paper, gone = d.flags.some(f => f.level === 'bad');
    $('result').innerHTML = verdict(gone ? 'bad' : worst === 'warn' ? 'warn' : 'good', gone ? 'Do not rely on this' : worst === 'warn' ? 'Read with care' : 'No problems on record', p.title, `<p>${paperMeta(p)}</p>`) + part('What the public record shows', flags(d.flags)) +
      part('Notices', p.notices.length ? `<ul class="list">${p.notices.map(n => `<li>${esc(n.label)}${n.year ? ', ' + n.year : ''}${n.doi ? ` <a href="https://doi.org/${esc(n.doi)}" target="_blank" rel="noopener noreferrer">Read the notice</a>` : ''}</li>`).join('')}</ul>` : '') +
      part(gone ? 'What it said before' : 'In its own words', d.key ? `<p>“${esc(d.key)}”</p>` : '') +
      `<div class="tools"><a class="btn" href="${link(p.url)}" target="_blank" rel="noopener noreferrer">Open the paper</a><button type="button" class="btn" data-keep="paper">Save to sources</button><button type="button" class="btn" data-copy="cite">Copy reference</button></div><p class="hint">A clean record means no notice was found. It does not prove the findings are right.</p>`;
  } else {
    $('result').innerHTML = verdict(worst === 'bad' ? 'bad' : 'info', d.site, d.title || d.url, `<p>${[esc(d.author), esc(d.date), `${d.words.toLocaleString('en-US')} words`].filter(Boolean).join(' · ')}</p>`) + part('What we could find out', flags(d.flags)) +
      part('Studies it links to', d.cited.length ? `<ul class="flags">${d.cited.map(c => `<li>${ICON[c.retracted ? 'bad' : 'good']}<span><a href="${link(c.url)}" target="_blank" rel="noopener noreferrer">${esc(c.title)}</a> (${c.year || 'no date'}). ${c.retracted ? 'Retracted.' : 'No retraction recorded.'}</span></li>`).join('')}</ul>` : '') +
      more('Other pages it links to', d.outside.length ? `<ul class="list">${d.outside.map(o => `<li><a href="${link(o.url)}" target="_blank" rel="noopener noreferrer">${esc(o.host)}</a></li>`).join('')}</ul>` : '') +
      `<div class="tools"><button type="button" class="btn main" data-use>Check a claim against this page</button><button type="button" class="btn" data-keep="page">Save to sources</button></div><p class="hint">We list facts you can check. We do not score how trustworthy a site is.</p>`;
  }
}
const waiting = t => `<div class="wait"><i></i>${t}</div>`;
const render = (m, d) => ({ claim: drawClaim, source: drawSource, research: drawResearch })[m](d);
const failed = (e, usesAI) => `<div class="note"><p>${esc(e.message)}.</p>${usesAI && [401, 402, 422, 429, 503].includes(e.status) ? `<div class="tools"><button type="button" class="btn main" data-ai>${ai ? 'Change my AI key' : 'Use your own AI key'}</button></div>` : ''}</div>`;
async function go() {
  let value = $('text').value.trim();
  if (mode !== 'source' && /^(https?:\/\/|www\.|(doi:)?\s*10\.\d{4,9}\/)\S+$/i.test(value)) setMode('source', value);
  if (value.length < 3) { $('text').focus(); return toast({ claim: 'Type a claim first', source: 'Paste a link or DOI first', research: 'Type a question first' }[mode]); }
  toast('');
  text[mode] = value;
  const list = usable();
  if (mode === 'claim' && !list.length) {
    $('result').innerHTML = `<div class="note"><p><b>There is nothing to check this against yet.</b> Add the report or records behind it, or search published research.</p><div class="tools"><button type="button" class="btn main" data-add>Add a source</button><button type="button" class="btn" data-research>Search research for this</button></div></div>`; $('result').scrollIntoView({ block: 'nearest' }); return;
  }
  if (mode === 'claim' && list.length > 20) return toast('Choose 20 sources or fewer');
  const mine = ++run, old = mode === 'claim' && last, now = mode;
  $('go').disabled = true; $('go').textContent = 'Checking…';
  if (old) $('result').classList.add('busy'); else $('result').innerHTML = waiting({ claim: 'Reading your sources', source: 'Looking up the source', research: 'Searching published papers' }[now]);
  try {
    const d = now === 'claim' ? await post('/api/investigate', { headline: value.slice(0, 300), consent: true, complete: P().complete === list.map(s => s.id).join(), docs: list.map(({ id, title, text }) => ({ id, title, text })) }) : await post(now === 'source' ? '/api/source' : '/api/research', { text: value });
    if (mine !== run) return;
    if (now === 'claim' && old?.reading && old.headline !== d.headline) d.compared = old.reading;
    last = d; if (now === 'claim') sortSources(d); render(now, d); remember(now, value, d); drawInput();
  } catch (e) { if (mine === run) { last = null; $('result').innerHTML = failed(e, now !== 'source'); } }
  finally { if (mine === run) { $('go').disabled = false; $('go').textContent = MODES[mode].go; $('result').classList.remove('busy'); } }
}
function reportText() {
  const r = last; return [`Claim: ${r.headline}`, `Result: ${document.querySelector('.verdict b').textContent}`, r.why, r.sentence && `Safe to say: ${r.sentence}`, ...(r.lineage?.origins || []).map(g => `Traced to ${r.lineage.titles[g.origin]}: ${g.paths.map(p => r.lineage.titles[p[0]]).join(', ')}`), ...r.working.map(w => `${w.title}\n${w.lines.join('\n')}`), 'Readings:', ...r.readings.map(x => `${x.site}, period ${x.period}: ${x.value} ${x.unit} (${r.lineage?.titles[x.doc] || x.doc}${x.retired ? ', replaced' : ''})`), 'Checked with SourceRabbit'].filter(Boolean).join('\n\n');
}

function projectText() {
  const p = P(), names = Object.fromEntries(GROUPS.map(g => [g[0], g[1]]));
  return [`# ${p.name}`, '## Sources', ...GROUPS.flatMap(([g]) => { const s = p.sources.filter(x => groupOf(x) === g); return s.length ? [`${names[g]}\n` + s.map(x => `- ${x.title}${x.note ? ` (${x.note})` : ''}${x.url ? ' ' + x.url : ''}`).join('\n')] : []; }), '## Checks', ...p.checks.map(c => `- ${c.text}\n  ${MODE_NAME[c.mode]}${c.stage ? ', ' + c.stage : ''}: ${c.label}${c.data.sentence ? `\n  Safe to say: ${c.data.sentence}` : ''}`), 'Made with SourceRabbit'].join('\n\n');
}
function askDialog(title, body, action, done, value) {
  const box = document.createElement('dialog');
  box.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${body ? `<p>${esc(body)}</p>` : ''}${value === undefined ? '' : `<label for="dn">Project name</label><input id="dn" maxlength="60" required value="${esc(value)}" placeholder="For example, Water story">`}<div class="row"><button type="button" class="btn" id="dc">Cancel</button><button class="btn main">${esc(action)}</button></div></form>`;
  document.body.append(box); box.showModal(); $('dn')?.select(); box.onclose = () => box.remove(); $('dc').onclick = () => box.close();
  box.querySelector('form').onsubmit = e => { e.preventDefault(); const v = $('dn')?.value.trim(); if (value !== undefined && !v) return; box.close(); done(v); };
}
function keep(which) {
  if (which === 'page') { const d = last; if (addSource({ kind: 'page', title: d.title || d.site, text: d.text, url: d.url, note: d.site })) toast('Saved to sources'); }
  else { const p = which === 'paper' ? last.paper : last.papers.find(x => x.n === Number(which)); if (addSource({ kind: 'paper', title: p.title, text: p.abstract, url: p.url, role: 'paper', on: false, note: [(p.authors[0] || '').split(' ').pop(), p.year, p.retracted ? 'retracted' : ''].filter(Boolean).join(' ') })) toast('Saved to sources'); }
  drawSide(); drawHead(); drawInput();
}

/* ---- events ---- */
$('form').onsubmit = e => { e.preventDefault(); go(); };
$('text').oninput = () => { text[mode] = $('text').value; };
$('text').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } };
const arrows = (e, keys, now, pick) => { const i = keys.indexOf(now), n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i + keys.length - 1 : -1; if (n >= 0) pick(keys[n % keys.length]); };
document.querySelector('.tabs').onkeydown = e => arrows(e, Object.keys(MODES), mode, m => { setMode(m); $('t-' + m).focus(); });
document.querySelector('.views').onkeydown = e => arrows(e, ['check', 'sources', 'history'], view, v => { show(v); $('v-' + v).focus(); });
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) { if (!e.target.closest('#side')) $('side').classList.remove('open'); return; }
  const d = b.dataset;
  if ('ai' in d) aiDialog();
  else if (d.mode) { if (d.mode !== mode) { setMode(d.mode); $('text').focus(); } }
  else if (d.view) show(d.view);
  else if (d.open) openProject(d.open);
  else if ('menu' in d) $('side').classList.toggle('open');
  else if ('new' in d) askDialog('New project', '', 'Create', v => { const p = blank(v); all.unshift(p); openProject(p.id); $('text').focus(); }, '');
  else if ('rename' in d) askDialog('Rename project', '', 'Save', v => { P().name = v; save(); draw(); }, P().name);
  else if ('delete' in d) askDialog(`Delete “${P().name}”?`, `This removes its ${P().sources.length} sources and ${P().checks.length} checks from this browser. It cannot be undone.`, 'Delete project', () => { all = all.filter(p => p.id !== openId); if (!all.some(p => !p.sample)) all.unshift(blank('My first project')); openProject(all[0].id); });
  else if ('reset' in d) { const k = P().sample; all = all.map(p => p.sample === k ? fromSample(k) : p); openProject('sample-' + k); }
  else if (d.run) { $('text').value = d.run; text[mode] = d.run; go(); }
  else if (d.stage) { P().stage = d.stage; save(); drawInput(); go(); }
  else if (d.edit) editSource(d.edit);
  else if (d.drop) { P().sources = P().sources.filter(s => s.id !== d.drop); save(); draw(); }
  else if (d.again) reopen(d.again);
  else if (d.forget) { P().checks = P().checks.filter(c => c.id !== d.forget); save(); draw(); }
  else if ('add' in d) editSource();
  else if ('pick' in d) $('pick').click();
  else if ('complete' in d) { P().complete = usable().map(s => s.id).join(); save(); go(); }
  else if ('research' in d) { setMode('research', $('text').value); go(); }
  else if (d.check) { setMode('source', d.check); go(); }
  else if (d.keep) keep(d.keep);
  else if ('use' in d) { keep('page'); setMode('claim', ''); scrollTo(0, 0); $('text').focus(); }
  else if ('print' in d) { for (const x of document.querySelectorAll('details.more')) x.open = true; print(); }
  else if (d.copy === 'sentence') copy(last.sentence);
  else if (d.copy === 'report') copy(reportText(), 'Report copied');
  else if (d.copy === 'project') copy(projectText(), 'Project summary copied');
  else if (d.copy === 'refs') copy(last.papers.map(cite).join('\n\n'), 'References copied');
  else if (d.copy === 'cite') copy(cite(last.paper), 'Reference copied');
  else if ('summary' in d) summary();
});
document.addEventListener('change', e => {
  if (e.target.id === 'pick') { addFiles([...e.target.files]); e.target.value = ''; }
  else if (e.target.dataset.on) { const s = P().sources.find(x => x.id === e.target.dataset.on); s.on = e.target.checked; save(); e.target.closest('li').classList.toggle('off', !s.on); }
});
$('filter').oninput = e => { filter = e.target.value; drawSources(); };
async function summary() {
  const mine = run, d = last; $('summary').innerHTML = waiting('Reading the abstracts and checking quotes');
  try { const s = (await post('/api/summary', { text: d.question })).summary; if (mine !== run) return; d.summary = s; $('summary').innerHTML = drawSummary(s, d.papers); save(); }
  catch (e) { if (mine === run) $('summary').innerHTML = failed(e, true); }
}
for (const t of ['dragover', 'dragleave', 'drop']) document.addEventListener(t, e => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); $('drop')?.classList.toggle('over', t === 'dragover'); if (t === 'drop') addFiles([...e.dataTransfer.files]); });
Promise.all([fetch('/api/samples').then(r => r.json()), fetch('/api/config').then(r => r.json())]).then(([s, c]) => { samples = s; config = c; load(); mode = 'claim'; text.claim = samples[P().sample]?.headline || ''; setMode('claim'); drawAI(); draw(); finishSignIn(); if (P().sample) go(); });
