import { KOLAR_CORRIDOR, DEFAULT_SETTINGS, makeContext, plan, startTrip, tryJoin, settle, expectedFare, sequentialPolicy, belief, recordDay, MAX_JOINERS } from '../engine/index.js';
import { LANGS, canListen, listenForNumber, speak } from './voice.js';
import { SAY } from './i18n.js';
import { drawMap, drawLeaflet } from './map.js';

const CORRIDOR = KOLAR_CORRIDOR;
const CRATE_KG = 15; // a tomato crate at Kolar APMC weighs about 15 kg (press reports, see CITATIONS.md)
const $ = (id) => document.getElementById(id);
const rs = (x) => `₹${Math.round(x).toLocaleString('en-IN')}`;
const pct = (x) => `${Math.round(100 * x)}%`;
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(Math.round(min % 60)).padStart(2, '0')}`;
const toMin = (t) => { if (!t) return undefined; const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const place = (id) => CORRIDOR.places.find((p) => p.id === id);
const placeName = (id) => place(id)?.name || id;
const shortName = (id) => placeName(id).replace(' (market)', '');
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
  { who: 'ramesh', from: 'DOD', to: 'K', kg: 150, by: '10:00', note: 'tomatoes, 10 crates' },
  { who: 'lakshmi', from: 'K', to: 'KHA', kg: 200, note: 'shop restock' },
  { who: 'iqbal', from: 'K', to: 'NER', kg: 120, note: 'fertiliser' },
  { who: 'kavya', from: 'CHU', to: 'K', kg: 80, note: 'vegetables' },
];

function load(key, fallback) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } }
function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage unavailable: keep in memory */ } }

const S = {
  lang: load('bh.lang', 'en'),
  people: load('bh.people', structuredClone(DEMO_PEOPLE)),
  ledger: load('bh.ledger', structuredClone(DEMO_LEDGER)),
  waitlist: load('bh.waitlist', []),
  ctx: null, trip: null, pending: null, nextId: 1, shown: null, settlement: null, lastQuotes: new Map(),
};

function toast(msg) { const t = $('toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => { t.style.display = 'none'; }, 4200); }
function sayOut(text) { const warn = speak(text, S.lang); if (warn) toast(warn); }
const beliefOf = (pid) => belief(S.ledger[pid], S.ctx?.prior || DEFAULT_SETTINGS.prior);
const policy = () => sequentialPolicy(beliefOf);
const personName = (pid) => S.people[pid]?.name || pid;

function showTab(name) {
  for (const b of $('tabs').querySelectorAll('button')) b.classList.toggle('on', b.dataset.tab === name);
  for (const t of ['trip', 'roll', 'day', 'record']) $(`tab-${t}`).classList.toggle('hidden', t !== name);
  if (name === 'roll') renderRoll();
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

function startRollCall(silent) {
  $('tripErr').textContent = '';
  const kg = Number($('aKg').value) * ($('aUnit').value === 'crates' ? CRATE_KG : 1);
  if (!(kg > 0)) { $('tripErr').textContent = 'Enter the anchor load.'; return; }
  try {
    S.ctx = makeContext({ corridor: CORRIDOR, settings: settingsFromForm(), anchor: { id: 'A', personId: 'anchor', name: $('aName').value || 'Anchor', origin: CORRIDOR.depot, dest: CORRIDOR.market, weightKg: kg, deadlineMin: toMin($('aBy').value) } });
    if (!plan(S.ctx, [])) throw new Error('The anchor trip itself does not fit: check capacity, start time and deadline.');
    S.trip = startTrip(S.ctx);
  } catch (e) { $('tripErr').textContent = e.message; return; }
  S.pending = null; S.shown = null; S.settlement = null; S.lastQuotes = new Map();
  $('result').innerHTML = '';
  if (!silent) showTab('roll');
}

function memberName(m) { return m.kind === 'anchor' ? S.ctx.anchor.name : personName(m.load.personId); }
function joinerLoads() { return S.trip.members.filter((m) => m.kind !== 'anchor').map((m) => m.load); }

function renderRoll() {
  if (!S.trip) { $('map').innerHTML = '<p class="muted">Start a trip first.</p>'; return; }
  const route = plan(S.ctx, joinerLoads());
  const hl = new Set(S.pending?.load ? [S.pending.load.origin, S.pending.load.dest] : []);
  $('map').innerHTML = drawMap(CORRIDOR, route, { highlight: hl });
  drawLeaflet($('lmap'), CORRIDOR, route, { highlight: hl }).then((ok) => { $('lmapWrap').classList.toggle('hidden', !ok); $('map').classList.toggle('hidden', ok); });
  $('mRet').textContent = pct(route.returnLoadedShare); $('bRet').style.width = pct(route.returnLoadedShare);
  $('mFill').textContent = pct(route.utilisation); $('bFill').style.width = pct(route.utilisation);
  $('mLoads').textContent = String(joinerLoads().length);
  const anchor = S.trip.members[0];
  $('promise').innerHTML = `Shared rate now: everyone in the pool pays <b>at most ${pct(S.trip.Q)}</b> of their solo fare.<small>${esc(S.ctx.anchor.name)} (anchor) was paying ${rs(anchor.solo)} for the whole tempo; now at most ${rs(anchor.quote)}. This promise holds even if someone does not show up: a reserve pays any gap.</small>`;

  $('members').innerHTML = `<table><thead><tr><th>Who</th><th>Load</th><th class="num">Solo</th><th class="num">Pays at most</th></tr></thead><tbody>${S.trip.members.map((m) => {
    const was = S.lastQuotes.get(m.id);
    const fell = was !== undefined && was > m.quote + 0.5;
    const L = m.load;
    return `<tr><td>${esc(memberName(m))}<br><span class="badge ${m.kind}">${m.kind === 'anchor' ? 'anchor' : m.kind === 'flat' ? 'flat add-on' : 'shared'}</span></td><td>${Math.round(L.weightKg)} kg<br><span class="muted">${esc(shortName(L.origin))} → ${esc(shortName(L.dest))}</span></td><td class="num">${rs(m.solo)}</td><td class="num">${fell ? `<span class="was">${rs(was)}</span>` : ''}<b>${rs(m.quote)}</b></td></tr>`;
  }).join('')}</tbody></table>`;

  $('stops').innerHTML = route.stops.map((s) => {
    const who = s.kind === 'start' ? 'leave with anchor load' : s.kind === 'end' ? 'back home' : s.kind === 'anchor-drop' ? 'drop anchor load' : `${s.kind === 'pickup' ? 'pick up' : 'drop'} ${esc(nameForLoad(s.loadId))}`;
    return `<li><b>${hhmm(s.arriveMin)}</b> ${esc(shortName(s.placeId))}: ${who} <span class="muted">(${Math.round(s.onboardKg)} kg on board)</span></li>`;
  }).join('') + `<li class="muted">${route.km.toFixed(1)} road km in total</li>`;

  const opts = [`<option value="">Choose…</option>`, ...Object.entries(S.people).map(([id, p]) => {
    const e = S.ledger[id] || { pledged: 0, shown: 0 };
    return `<option value="${id}">${esc(p.name)} · kept ${e.shown} of ${e.pledged}</option>`;
  }), `<option value="__new">+ New person</option>`];
  const cur = $('pWho').value; $('pWho').innerHTML = opts.join(''); if (cur) $('pWho').value = cur;
  renderWaitlist();
}

function renderWaitlist() {
  const box = $('waitlist');
  if (!S.waitlist.length) { box.innerHTML = ''; box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  box.innerHTML = `<h3>Waiting from earlier trips (${S.waitlist.length})</h3>` + S.waitlist.map((w, i) => `<div class="wl"><span><b>${esc(personName(w.personId))}</b> · ${Math.round(w.weightKg)} kg ${esc(shortName(w.origin))} → ${esc(shortName(w.dest))}</span><span><button class="btn small" data-wl="${i}">Check</button> <button class="btn ghost small" data-wldel="${i}">✕</button></span></div>`).join('');
  for (const b of box.querySelectorAll('button[data-wl]')) b.onclick = () => { const w = S.waitlist[Number(b.dataset.wl)]; check({ ...w, id: `L${S.nextId++}`, fromWaitlist: Number(b.dataset.wl) }); };
  for (const b of box.querySelectorAll('button[data-wldel]')) b.onclick = () => { S.waitlist.splice(Number(b.dataset.wldel), 1); save('bh.waitlist', S.waitlist); renderWaitlist(); };
}

function nameForLoad(loadId) {
  const m = S.trip.members.find((x) => x.id === loadId);
  return m ? memberName(m) : loadId;
}

function fillPlaceSelects() {
  const o = CORRIDOR.places.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
  $('pFrom').innerHTML = o; $('pTo').innerHTML = o;
  $('pFrom').value = 'K'; $('pTo').value = 'NAR';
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
  const qty = Number($('pKg').value);
  const kg = qty * ($('pUnit').value === 'crates' ? CRATE_KG : 1);
  if (!(kg > 0)) throw new Error('Enter the weight (or tap the microphone).');
  if (kg > S.ctx.vehicle.capacityKg) throw new Error('That is more than the tempo can carry.');
  const from = $('pFrom').value; const to = $('pTo').value;
  if (from === to) throw new Error('From and To must be different places.');
  return { id: `L${S.nextId++}`, personId: who, origin: from, dest: to, weightKg: kg, deadlineMin: toMin($('pBy').value) };
}

function check(loadObj) {
  if (!S.trip) startRollCall(true);
  if (S.trip.members.length - 1 >= MAX_JOINERS) { toast(`This prototype plans up to ${MAX_JOINERS} joiner loads per trip.`); return; }
  let L;
  try { L = loadObj || readPledge(); } catch (e) { toast(e.message); return; }
  const res = tryJoin(S.ctx, S.trip, L, policy());
  const exp = res.decision === 'shared' ? expectedFare(S.ctx, res.state, L.id, beliefOf) : res.quote;
  S.pending = { load: L, res, exp };
  renderResult();
  renderRoll();
  $('result').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function pendingSpeech() {
  const { load: L, res } = S.pending;
  const v = { name: personName(L.personId), kg: Math.round(L.weightKg), from: shortName(L.origin), to: shortName(L.dest), solo: res.solo, quote: res.quote ?? 0 };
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
    <p style="margin:8px 0 0"><b>${esc(personName(L.personId))}</b>: ${Math.round(L.weightKg)} kg, ${esc(shortName(L.origin))} → ${esc(shortName(L.dest))}</p>
    ${body}
    <p class="muted">Show-up record: kept ${e.shown} of ${e.pledged} pledges · belief ${pct(b)}</p>
    <div class="actions">
      <button class="btn ghost small" id="sayBtn">🔊 Read aloud</button>
      ${res.decision === 'reject' ? '<button class="btn small" id="waitBtn">Put on the next trip\'s list</button>' : '<button class="btn small" id="confirmBtn">They said yes: confirm</button>'}
      <button class="btn ghost small" id="dropBtn">Clear</button>
    </div></div>`;
  $('sayBtn').onclick = () => sayOut(pendingSpeech());
  $('dropBtn').onclick = () => { S.pending = null; renderResult(); renderRoll(); };
  if ($('confirmBtn')) $('confirmBtn').onclick = confirmPending;
  if ($('waitBtn')) $('waitBtn').onclick = () => {
    const { id, fromWaitlist, ...rest } = S.pending.load;
    if (fromWaitlist === undefined) { S.waitlist.push(rest); save('bh.waitlist', S.waitlist); }
    S.pending = null; renderResult(); renderRoll(); toast('Saved. It will be offered on the next trip.');
  };
}

function confirmPending() {
  S.lastQuotes = new Map(S.trip.members.map((m) => [m.id, m.quote]));
  S.trip = S.pending.res.state;
  const L = S.pending.load;
  if (L.fromWaitlist !== undefined) { S.waitlist.splice(L.fromWaitlist, 1); save('bh.waitlist', S.waitlist); }
  S.pending = null; S.shown = null;
  $('pKg').value = ''; $('pBy').value = ''; $('heard').textContent = '';
  renderResult(); renderRoll();
  toast(`${personName(L.personId)} is on the trip. Earlier promises did not go up.`);
}

function loadDemo() {
  if (!S.trip) startRollCall(true);
  for (const d of DEMO_PLEDGES) {
    if (S.trip.members.length - 1 >= MAX_JOINERS) break;
    const L = { id: `L${S.nextId++}`, personId: d.who, origin: d.from, dest: d.to, weightKg: d.kg, deadlineMin: toMin(d.by) };
    const res = tryJoin(S.ctx, S.trip, L, policy());
    if (res.decision !== 'reject') { S.lastQuotes = new Map(S.trip.members.map((m) => [m.id, m.quote])); S.trip = res.state; }
  }
  S.pending = null; renderResult(); renderRoll();
  toast('Four demo pledges checked and confirmed. Now add one yourself, or go to Trip day.');
}

function planText() {
  const route = plan(S.ctx, joinerLoads());
  const lines = route.stops.map((s) => `${hhmm(s.arriveMin)} ${shortName(s.placeId)}: ${s.kind === 'start' ? 'start' : s.kind === 'end' ? 'home' : s.kind === 'anchor-drop' ? 'drop anchor' : `${s.kind === 'pickup' ? 'pick up' : 'drop'} ${nameForLoad(s.loadId)}`}`);
  const fares = S.trip.members.map((m) => `${memberName(m)}: at most ${rs(m.quote)} (solo ${rs(m.solo)})`);
  return `Backhaul tempo plan\n${lines.join('\n')}\n${route.km.toFixed(1)} road km\n\nPromised fares\n${fares.join('\n')}`;
}

function renderDay() {
  if (!S.trip) { $('showList').innerHTML = '<p class="muted">Start a trip and add pledges first.</p>'; return; }
  const js = S.trip.members.filter((m) => m.kind !== 'anchor');
  if (!S.shown) S.shown = new Set(js.map((m) => m.id));
  $('showList').innerHTML = js.length ? js.map((m) => `<label class="check"><input type="checkbox" data-id="${m.id}" ${S.shown.has(m.id) ? 'checked' : ''}> <span><b>${esc(memberName(m))}</b> · ${Math.round(m.load.weightKg)} kg ${esc(shortName(m.load.origin))} → ${esc(shortName(m.load.dest))} <span class="muted">(record ${pct(beliefOf(m.load.personId))})</span></span></label>`).join('') : '<p class="muted">No joiners yet: the tempo would come back empty.</p>';
  for (const cb of $('showList').querySelectorAll('input')) cb.onchange = () => { cb.checked ? S.shown.add(cb.dataset.id) : S.shown.delete(cb.dataset.id); };
}

function randomDay() {
  const js = S.trip?.members.filter((m) => m.kind !== 'anchor') || [];
  S.shown = new Set(js.filter((m) => Math.random() < beliefOf(m.load.personId)).map((m) => m.id));
  renderDay();
}

function receiptText(row, m) {
  return `Backhaul receipt. ${memberName(m)}: solo fare ${rs(row.solo)}, promised at most ${rs(row.quote)}, you pay ${rs(row.pays)}.${row.topUp > 0.5 ? ` The reserve paid ${rs(row.topUp)} for you.` : ''}`;
}

function doSettle() {
  if (!S.trip) return;
  const s = settle(S.ctx, S.trip, S.shown || new Set(), { reserve: true });
  S.settlement = s;
  const noShows = S.trip.members.filter((m) => m.kind !== 'anchor' && !S.shown.has(m.id)).map(memberName);
  $('settleCard').classList.remove('hidden');
  $('settleSummary').innerHTML = `<div class="promise">Promised: at most <b>${pct(s.Q)}</b> of solo. On the day: <b>${pct(Math.max(0, s.r))}</b>.
    <small>${noShows.length ? `Did not show: ${noShows.map(esc).join(', ')}. ` : 'Everyone showed. '}${s.needsTopUp ? `The reserve pays <b>${rs(s.reserveRs)}</b> so nobody pays above their promise.` : 'No top-up needed: everyone pays at or below their promise.'} Driver is paid ${rs(s.D)} for ${s.route.km.toFixed(1)} road km.</small></div>`;
  $('receipts').innerHTML = `<table><thead><tr><th>Who</th><th class="num">Solo</th><th class="num">Promised</th><th class="num">Pays</th><th></th></tr></thead><tbody>${s.rows.map((row, i) => {
    const m = S.trip.members[i];
    if (!row.shown) return `<tr><td>${esc(memberName(m))}</td><td colspan="4" class="muted">did not show · pays nothing · record updated</td></tr>`;
    const over = row.topUp > 0.5 ? `<span class="muted">reserve paid ${rs(row.topUp)}</span>` : '';
    return `<tr><td>${esc(memberName(m))}</td><td class="num">${rs(row.solo)}</td><td class="num">${rs(row.quote)}</td><td class="num"><b>${rs(row.pays)}</b><br>${over}</td><td class="nowrap"><button class="btn ghost small" data-say="${i}" aria-label="Read receipt aloud">🔊</button> <a class="btn ghost small" href="sms:?body=${encodeURIComponent(receiptText(row, m))}" aria-label="Send receipt by SMS">SMS</a></td></tr>`;
  }).join('')}</tbody></table>`;
  for (const b of $('receipts').querySelectorAll('button[data-say]')) {
    b.onclick = () => {
      const i = Number(b.dataset.say); const row = s.rows[i]; const m = S.trip.members[i];
      sayOut(SAY[S.lang].receipt({ name: memberName(m), solo: row.solo, quote: row.quote, pays: row.pays, topUp: row.topUp }));
    };
  }
  const all = s.rows.map((row, i) => (row.shown ? receiptText(row, S.trip.members[i]) : `${memberName(S.trip.members[i])}: did not show.`)).join('\n');
  $('waReceipts').href = `https://wa.me/?text=${encodeURIComponent(all)}`;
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
  $('startBtn').onclick = () => startRollCall(false);
  $('checkBtn').onclick = () => check();
  $('demoBtn').onclick = loadDemo;
  $('settleBtn').onclick = doSettle;
  $('randomBtn').onclick = randomDay;
  $('saveDayBtn').onclick = saveDay;
  $('waPlan').onclick = (e) => { if (!S.trip) { e.preventDefault(); return; } $('waPlan').href = `https://wa.me/?text=${encodeURIComponent(planText())}`; };
  $('resetBtn').onclick = () => { S.people = structuredClone(DEMO_PEOPLE); S.ledger = structuredClone(DEMO_LEDGER); S.waitlist = []; save('bh.people', S.people); save('bh.ledger', S.ledger); save('bh.waitlist', S.waitlist); renderLedger(); toast('Demo data reset.'); };
  $('pWho').onchange = () => $('newWrap').classList.toggle('hidden', $('pWho').value !== '__new');
  if (!canListen) { $('micBtn').disabled = true; $('micBtn').title = 'Speech input is not supported in this browser'; }
  $('micBtn').onclick = () => {
    $('heard').textContent = 'Listening…';
    listenForNumber(S.lang, (n, text) => {
      if (n === null) { $('heard').textContent = `Heard "${text}" but no number. Type it instead.`; return; }
      $('pKg').value = String(n);
      if (/crate|ಕ್ರೇಟ್|क्रेट|box|ಬಾಕ್ಸ್|पेटी|डब्बा/i.test(text)) $('pUnit').value = 'crates';
      $('heard').textContent = `Heard "${text}" → ${n} ${$('pUnit').value}. Check it before you tap Check price.`;
    }, (err) => { $('heard').textContent = err; });
  };
  $('corrNote').textContent = `${CORRIDOR.places.length} real places around Kolar, Karnataka. ${CORRIDOR.source}`;
  fillPlaceSelects();
  startRollCall(true);
  showTab('trip');
  if ('speechSynthesis' in window) window.speechSynthesis.getVoices();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}

init();
