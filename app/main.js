import { DEFAULT_CORRIDOR, DEFAULT_SETTINGS, makeContext, plan, startTrip, tryJoin, settle, expectedFare, sequentialPolicy, belief, recordDay, MAX_JOINERS } from '../engine/index.js';
import { LANGS, canListen, listenForNumber, speak } from './voice.js';
import { SAY } from './i18n.js';
import { drawMap } from './map.js';

const $ = (id) => document.getElementById(id);
const rs = (x) => `₹${Math.round(x).toLocaleString('en-IN')}`;
const pct = (x) => `${Math.round(100 * x)}%`;
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(Math.round(min % 60)).padStart(2, '0')}`;
const toMin = (t) => { if (!t) return undefined; const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const placeName = (id) => DEFAULT_CORRIDOR.places.find((p) => p.id === id)?.name || id;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// SYNTHETIC demo people and records. Not real people.
const DEMO_PEOPLE = {
  ramesh: { name: 'Ramesh' }, lakshmi: { name: 'Lakshmi' }, iqbal: { name: 'Iqbal' }, kavya: { name: 'Kavya' },
  shivu: { name: 'Shivu' }, manjula: { name: 'Manjula' }, raju: { name: 'Raju' }, savitha: { name: 'Savitha' },
};
const DEMO_LEDGER = {
  ramesh: { pledged: 9, shown: 9 }, lakshmi: { pledged: 6, shown: 6 }, iqbal: { pledged: 6, shown: 3 }, kavya: { pledged: 0, shown: 0 },
  shivu: { pledged: 10, shown: 9 }, manjula: { pledged: 4, shown: 2 }, raju: { pledged: 7, shown: 6 }, savitha: { pledged: 3, shown: 1 },
};
const DEMO_PLEDGES = [
  { who: 'ramesh', from: 'H3', to: 'M', kg: 150, by: '10:00' },
  { who: 'lakshmi', from: 'W', to: 'H2', kg: 200 },
  { who: 'iqbal', from: 'F', to: 'H5', kg: 120 },
  { who: 'kavya', from: 'H6', to: 'M', kg: 80 },
];

function load(key, fallback) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } }
function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage unavailable: keep in memory */ } }

const S = {
  lang: load('bh.lang', 'en'),
  people: load('bh.people', structuredClone(DEMO_PEOPLE)),
  ledger: load('bh.ledger', structuredClone(DEMO_LEDGER)),
  ctx: null, trip: null, pending: null, nextId: 1, shown: null, settlement: null, lastQuotes: new Map(),
};

function toast(msg) { const t = $('toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => { t.style.display = 'none'; }, 4200); }
function sayOut(text) { const warn = speak(text, S.lang); if (warn) toast(warn); }
const beliefOf = (pid) => belief(S.ledger[pid], S.ctx?.prior || DEFAULT_SETTINGS.prior);
const policy = () => sequentialPolicy(beliefOf);

function showTab(name) {
  for (const b of $('tabs').querySelectorAll('button')) b.classList.toggle('on', b.dataset.tab === name);
  for (const t of ['trip', 'roll', 'day', 'record']) $(`tab-${t}`).classList.toggle('hidden', t !== name);
  if (name === 'day') renderDay();
  if (name === 'record') renderLedger();
  window.scrollTo({ top: 0 });
}

function settingsFromForm() {
  const n = (id) => Number($(id).value);
  return {
    vehicle: { capacityKg: n('sCap'), speedKmh: n('sSpeed'), startMin: toMin($('aStart').value) },
    rate: { baseRs: n('sBase'), perKmRs: n('sKm'), stopFeeRs: n('sStop') },
    epsilon: Math.min(0.5, Math.max(0.001, n('sEps') / 100)),
  };
}

function startRollCall() {
  $('tripErr').textContent = '';
  const kg = Number($('aKg').value);
  if (!(kg > 0)) { $('tripErr').textContent = 'Enter the anchor load in kg.'; return; }
  try {
    S.ctx = makeContext({ settings: settingsFromForm(), anchor: { id: 'A', personId: 'anchor', name: $('aName').value || 'Anchor', origin: 'V', dest: 'M', weightKg: kg, deadlineMin: toMin($('aBy').value) } });
    if (!plan(S.ctx, [])) throw new Error('The anchor trip itself does not fit: check capacity, start time and deadline.');
    S.trip = startTrip(S.ctx);
  } catch (e) { $('tripErr').textContent = e.message; return; }
  S.pending = null; S.shown = null; S.settlement = null; S.lastQuotes = new Map();
  $('result').innerHTML = '';
  renderRoll();
  showTab('roll');
}

function memberName(m) { return m.kind === 'anchor' ? S.ctx.anchor.name : (S.people[m.load.personId]?.name || m.load.personId); }

function renderRoll() {
  if (!S.trip) { $('map').innerHTML = '<p class="muted">Start a trip first.</p>'; return; }
  const loads = S.trip.members.filter((m) => m.kind !== 'anchor').map((m) => m.load);
  const route = plan(S.ctx, loads);
  const hl = new Set(S.pending?.load ? [S.pending.load.origin, S.pending.load.dest] : []);
  $('map').innerHTML = drawMap(DEFAULT_CORRIDOR, route, { highlight: hl });
  $('mRet').textContent = pct(route.returnLoadedShare); $('bRet').style.width = pct(route.returnLoadedShare);
  $('mFill').textContent = pct(route.utilisation); $('bFill').style.width = pct(route.utilisation);
  $('mLoads').textContent = String(loads.length);
  const anchor = S.trip.members[0];
  $('promise').innerHTML = `Shared rate now: everyone in the pool pays <b>at most ${pct(S.trip.Q)}</b> of their solo fare.<small>${esc(S.ctx.anchor.name)} (anchor) was paying ${rs(anchor.solo)} for the whole tempo; now at most ${rs(anchor.quote)}. This promise holds even if someone does not show up: a reserve pays any gap.</small>`;

  $('members').innerHTML = `<table><thead><tr><th>Who</th><th>Load</th><th class="num">Solo</th><th class="num">Pays at most</th></tr></thead><tbody>${S.trip.members.map((m) => {
    const was = S.lastQuotes.get(m.id);
    const fell = was !== undefined && was > m.quote + 0.5;
    const L = m.load;
    const what = m.kind === 'anchor' ? `${L.weightKg} kg V→M` : `${Math.round(L.weightKg)} kg ${L.origin}→${L.dest}`;
    return `<tr><td>${esc(memberName(m))}<br><span class="badge ${m.kind}">${m.kind === 'anchor' ? 'anchor' : m.kind === 'flat' ? 'flat add-on' : 'shared'}</span></td><td>${what}</td><td class="num">${rs(m.solo)}</td><td class="num">${fell ? `<span class="was">${rs(was)}</span>` : ''}<b>${rs(m.quote)}</b></td></tr>`;
  }).join('')}</tbody></table>`;

  $('stops').innerHTML = route.stops.map((s) => {
    const who = s.kind === 'start' ? 'leave with anchor load' : s.kind === 'end' ? 'back home' : s.kind === 'anchor-drop' ? 'drop anchor load' : `${s.kind === 'pickup' ? 'pick up' : 'drop'} ${esc(nameForLoad(s.loadId))}`;
    return `<li><b>${hhmm(s.arriveMin)}</b> ${esc(placeName(s.placeId))}: ${who} <span class="muted">(${Math.round(s.onboardKg)} kg on board)</span></li>`;
  }).join('') + `<li class="muted">${route.km.toFixed(1)} km in total</li>`;

  const opts = [`<option value="">Choose…</option>`, ...Object.entries(S.people).map(([id, p]) => {
    const e = S.ledger[id] || { pledged: 0, shown: 0 };
    return `<option value="${id}">${esc(p.name)} · kept ${e.shown} of ${e.pledged}</option>`;
  }), `<option value="__new">+ New person</option>`];
  const cur = $('pWho').value; $('pWho').innerHTML = opts.join(''); if (cur) $('pWho').value = cur;
}

function nameForLoad(loadId) {
  const m = S.trip.members.find((x) => x.id === loadId);
  return m ? memberName(m) : loadId;
}

function fillPlaceSelects() {
  const o = DEFAULT_CORRIDOR.places.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
  $('pFrom').innerHTML = o; $('pTo').innerHTML = o;
  $('pFrom').value = 'H3'; $('pTo').value = 'M';
}

function readPledge() {
  let who = $('pWho').value;
  if (!who) throw new Error('Choose who is pledging.');
  if (who === '__new') {
    const name = $('pNew').value.trim();
    if (!name) throw new Error("Type the new person's name.");
    who = `p${Date.now().toString(36)}`;
    S.people[who] = { name };
    save('bh.people', S.people);
  }
  const kg = Number($('pKg').value);
  if (!(kg > 0)) throw new Error('Enter the weight in kg (or tap the microphone).');
  if (kg > S.ctx.vehicle.capacityKg) throw new Error('That is more than the tempo can carry.');
  const from = $('pFrom').value; const to = $('pTo').value;
  if (from === to) throw new Error('From and To must be different places.');
  return { id: `L${S.nextId++}`, personId: who, origin: from, dest: to, weightKg: kg, deadlineMin: toMin($('pBy').value) };
}

function check(loadObj) {
  if (S.trip.members.length - 1 >= MAX_JOINERS) { toast(`This prototype plans up to ${MAX_JOINERS} joiner loads per trip.`); return; }
  let L;
  try { L = loadObj || readPledge(); } catch (e) { toast(e.message); return; }
  const res = tryJoin(S.ctx, S.trip, L, policy());
  const exp = res.decision === 'shared' ? expectedFare(S.ctx, res.state, L.id, beliefOf) : res.quote;
  S.pending = { load: L, res, exp };
  renderResult();
  renderRoll();
}

function pendingSpeech() {
  const { load: L, res } = S.pending;
  const v = { name: S.people[L.personId]?.name || '', kg: Math.round(L.weightKg), from: placeName(L.origin), to: placeName(L.dest), solo: res.solo, quote: res.quote ?? 0 };
  return SAY[S.lang][res.decision](v);
}

function renderResult() {
  if (!S.pending) { $('result').innerHTML = ''; return; }
  const { load: L, res, exp } = S.pending;
  const e = S.ledger[L.personId] || { pledged: 0, shown: 0 };
  const b = beliefOf(L.personId);
  const title = res.decision === 'shared' ? 'Joins the shared pool' : res.decision === 'flat' ? 'Joins with a flat add-on' : 'Not on this trip';
  const body = res.decision === 'reject'
    ? `<p>${esc(res.reason)}.</p>`
    : `<div class="kv"><span>Hiring the tempo alone</span><span>${rs(res.solo)}</span><span>Promise: pays at most</span><span class="big">${rs(res.quote)}</span><span class="muted">Likely fare (forecast)</span><span class="muted">${rs(exp)}</span></div><p class="muted">${esc(res.reason)}.</p>`;
  $('result').innerHTML = `<div class="result ${res.decision}"><span class="badge ${res.decision}">${title}</span>
    <p style="margin:8px 0 0"><b>${esc(S.people[L.personId]?.name || '')}</b>: ${Math.round(L.weightKg)} kg, ${esc(placeName(L.origin))} → ${esc(placeName(L.dest))}</p>
    ${body}
    <p class="muted">Show-up record: kept ${e.shown} of ${e.pledged} pledges · belief ${pct(b)}</p>
    <div class="actions">
      <button class="btn ghost small" id="sayBtn">🔊 Read aloud</button>
      ${res.decision === 'reject' ? '' : '<button class="btn small" id="confirmBtn">They said yes: confirm</button>'}
      <button class="btn ghost small" id="dropBtn">Clear</button>
    </div></div>`;
  $('sayBtn').onclick = () => sayOut(pendingSpeech());
  $('dropBtn').onclick = () => { S.pending = null; renderResult(); renderRoll(); };
  if ($('confirmBtn')) $('confirmBtn').onclick = confirmPending;
}

function confirmPending() {
  S.lastQuotes = new Map(S.trip.members.map((m) => [m.id, m.quote]));
  S.trip = S.pending.res.state;
  const name = S.people[S.pending.load.personId]?.name;
  S.pending = null; S.shown = null;
  $('pKg').value = ''; $('pBy').value = ''; $('heard').textContent = '';
  renderResult(); renderRoll();
  toast(`${name} is on the trip. Earlier promises did not go up.`);
}

async function loadDemo() {
  if (!S.trip) startRollCall();
  for (const d of DEMO_PLEDGES) {
    if (S.trip.members.length - 1 >= MAX_JOINERS) break;
    const L = { id: `L${S.nextId++}`, personId: d.who, origin: d.from, dest: d.to, weightKg: d.kg, deadlineMin: toMin(d.by) };
    const res = tryJoin(S.ctx, S.trip, L, policy());
    if (res.decision !== 'reject') { S.lastQuotes = new Map(S.trip.members.map((m) => [m.id, m.quote])); S.trip = res.state; }
  }
  S.pending = null; renderResult(); renderRoll();
  toast('Four demo pledges checked and confirmed. Now try adding one yourself, or go to Trip day.');
}

function renderDay() {
  if (!S.trip) { $('showList').innerHTML = '<p class="muted">Start a trip and add pledges first.</p>'; return; }
  const js = S.trip.members.filter((m) => m.kind !== 'anchor');
  if (!S.shown) S.shown = new Set(js.map((m) => m.id));
  $('showList').innerHTML = js.length ? js.map((m) => `<label class="check"><input type="checkbox" data-id="${m.id}" ${S.shown.has(m.id) ? 'checked' : ''}> <span><b>${esc(memberName(m))}</b> · ${Math.round(m.load.weightKg)} kg ${m.load.origin}→${m.load.dest} <span class="muted">(record ${pct(beliefOf(m.load.personId))})</span></span></label>`).join('') : '<p class="muted">No joiners yet: the tempo would come back empty.</p>';
  for (const cb of $('showList').querySelectorAll('input')) cb.onchange = () => { cb.checked ? S.shown.add(cb.dataset.id) : S.shown.delete(cb.dataset.id); };
}

function randomDay() {
  const js = S.trip?.members.filter((m) => m.kind !== 'anchor') || [];
  S.shown = new Set(js.filter((m) => Math.random() < beliefOf(m.load.personId)).map((m) => m.id));
  renderDay();
}

function doSettle() {
  if (!S.trip) return;
  const s = settle(S.ctx, S.trip, S.shown || new Set(), { reserve: true });
  S.settlement = s;
  const noShows = S.trip.members.filter((m) => m.kind !== 'anchor' && !S.shown.has(m.id)).map(memberName);
  $('settleCard').classList.remove('hidden');
  $('settleSummary').innerHTML = `<div class="promise">Promised: at most <b>${pct(s.Q)}</b> of solo. On the day: <b>${pct(Math.max(0, s.r))}</b>.
    <small>${noShows.length ? `Did not show: ${noShows.map(esc).join(', ')}. ` : 'Everyone showed. '}${s.needsTopUp ? `The reserve pays <b>${rs(s.reserveRs)}</b> so nobody pays above their promise.` : 'No top-up needed: everyone pays at or below their promise.'} Driver is paid ${rs(s.D)} for ${s.route.km.toFixed(1)} km.</small></div>`;
  $('receipts').innerHTML = `<table><thead><tr><th>Who</th><th class="num">Solo</th><th class="num">Promised</th><th class="num">Pays</th><th></th></tr></thead><tbody>${s.rows.map((row, i) => {
    const m = S.trip.members[i];
    if (!row.shown) return `<tr><td>${esc(memberName(m))}</td><td colspan="4" class="muted">did not show · pays nothing · record updated</td></tr>`;
    const over = row.topUp > 0.5 ? `<span class="muted">reserve paid ${rs(row.topUp)}</span>` : '';
    return `<tr><td>${esc(memberName(m))}</td><td class="num">${rs(row.solo)}</td><td class="num">${rs(row.quote)}</td><td class="num"><b>${rs(row.pays)}</b><br>${over}</td><td><button class="btn ghost small" data-say="${i}">🔊</button></td></tr>`;
  }).join('')}</tbody></table>`;
  for (const b of $('receipts').querySelectorAll('button[data-say]')) {
    b.onclick = () => {
      const i = Number(b.dataset.say); const row = s.rows[i]; const m = S.trip.members[i];
      sayOut(SAY[S.lang].receipt({ name: memberName(m), solo: row.solo, quote: row.quote, pays: row.pays, topUp: row.topUp }));
    };
  }
  $('settleCard').scrollIntoView({ behavior: 'smooth' });
}

function saveDay() {
  if (!S.trip || !S.settlement) return;
  S.ledger = recordDay(S.ledger, S.trip.members, S.shown);
  save('bh.ledger', S.ledger);
  S.trip = null; S.settlement = null; S.shown = null;
  $('settleCard').classList.add('hidden');
  toast('Record updated. Start the next trip.');
  showTab('record');
}

function renderLedger() {
  const rows = Object.entries(S.people).map(([id, p]) => {
    const e = S.ledger[id] || { pledged: 0, shown: 0 };
    return `<tr><td>${esc(p.name)}</td><td class="num">${e.pledged}</td><td class="num">${e.shown}</td><td class="num"><b>${pct(belief(e, DEFAULT_SETTINGS.prior))}</b></td></tr>`;
  }).join('');
  $('ledger').innerHTML = `<table><thead><tr><th>Person</th><th class="num">Pledged</th><th class="num">Showed</th><th class="num">Belief</th></tr></thead><tbody>${rows}</tbody></table><p class="muted">Belief = (showed + 1) ÷ (pledged + 2). People listed are synthetic demo data.</p>`;
}

function init() {
  $('lang').innerHTML = Object.entries(LANGS).map(([k, v]) => `<option value="${k}">🔊 ${v.label}</option>`).join('');
  $('lang').value = S.lang;
  $('lang').onchange = () => { S.lang = $('lang').value; save('bh.lang', S.lang); };
  for (const b of $('tabs').querySelectorAll('button')) b.onclick = () => showTab(b.dataset.tab);
  $('startBtn').onclick = startRollCall;
  $('checkBtn').onclick = () => check();
  $('demoBtn').onclick = loadDemo;
  $('settleBtn').onclick = doSettle;
  $('randomBtn').onclick = randomDay;
  $('saveDayBtn').onclick = saveDay;
  $('resetBtn').onclick = () => { S.people = structuredClone(DEMO_PEOPLE); S.ledger = structuredClone(DEMO_LEDGER); save('bh.people', S.people); save('bh.ledger', S.ledger); renderLedger(); toast('Demo data reset.'); };
  $('pWho').onchange = () => $('newWrap').classList.toggle('hidden', $('pWho').value !== '__new');
  if (!canListen) { $('micBtn').disabled = true; $('micBtn').title = 'Speech input is not supported in this browser'; }
  $('micBtn').onclick = () => {
    $('heard').textContent = 'Listening…';
    listenForNumber(S.lang, (n, text) => {
      if (n === null) { $('heard').textContent = `Heard "${text}" but no number. Type it instead.`; return; }
      $('pKg').value = String(n);
      $('heard').textContent = `Heard "${text}" → ${n} kg. Check the number before you tap Check price.`;
    }, (err) => { $('heard').textContent = err; });
  };
  fillPlaceSelects();
  startRollCall();
  showTab('trip');
  if ('speechSynthesis' in window) window.speechSynthesis.getVoices();
}

init();
