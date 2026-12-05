import { makeContext, startTrip, tryJoin, settle, sequentialPolicy, PLAIN_POLICY, belief, KOLAR_CORRIDOR } from '../engine/index.js';
import { makeTrip } from '../harness/scenarios.js';

const $ = (id) => document.getElementById(id);
const rs = (x) => `₹${Math.round(x).toLocaleString('en-IN')}`;
const pct = (x, d = 1) => `${(100 * x).toFixed(d)}%`;
const place = (id) => KOLAR_CORRIDOR.places.find((p) => p.id === id)?.name || id;

function replay(seed) {
  const trip = makeTrip(seed);
  const name = (pid) => (pid === 'anchor' ? 'Anchor' : `Person ${pid.slice(1)}`);
  const run = (pol, reserve) => {
    const ctx = makeContext({ corridor: trip.corridor, anchor: trip.anchor });
    let st = startTrip(ctx);
    const steps = [];
    for (const L of trip.loads) {
      const before = new Map(st.members.map((m) => [m.id, m.quote]));
      const r = tryJoin(ctx, st, L, pol);
      st = r.state;
      steps.push({ L, decision: r.decision, quotes: st.members.map((m) => ({ id: m.id, pid: m.load.personId, q: m.quote, rose: before.has(m.id) && m.quote > before.get(m.id) + 0.5 })) });
    }
    const shown = new Set(st.members.filter((m) => m.kind !== 'anchor' && trip.people[m.load.personId].showsToday).map((m) => m.id));
    return { steps, st, s: settle(ctx, st, shown, { reserve }), shown };
  };
  const plain = run(PLAIN_POLICY, false);
  const seqAll = run(sequentialPolicy(() => 1), false);
  const ours = run(sequentialPolicy((pid) => belief(trip.people[pid])), true);

  const pledgeList = trip.loads.map((L, i) => {
    const p = trip.people[L.personId];
    return `<li>${name(L.personId)} pledges ${Math.round(L.weightKg)} kg, ${place(L.origin)} → ${place(L.dest)} <span class="muted">(record: kept ${p.shown} of ${p.pledged})</span>${p.showsToday ? '' : ' · <b class="warn">does not show up on the day</b>'}</li>`;
  }).join('');

  const label = (id) => (id === 'A' ? 'Anchor' : `P${id.slice(1)}`);
  const stepTable = (r, title) => {
    const head = `<tr><th>Who</th>${r.steps.map((s, i) => `<th class="num">+P${s.L.id.slice(1)}${s.decision === 'reject' ? '✗' : s.decision === 'flat' ? ' flat' : ''}</th>`).join('')}<th class="num">Day</th></tr>`;
    const body = r.st.members.map((m, mi) => {
      const cells = r.steps.map((s) => { const q = s.quotes.find((x) => x.id === m.id); return q ? `<td class="num ${q.rose ? 'bad' : ''}">${rs(q.q)}${q.rose ? '↑' : ''}</td>` : '<td class="num muted">·</td>'; }).join('');
      const row = r.s.rows[mi];
      const day = !row.shown ? '<td class="num muted">no-show</td>' : `<td class="num ${row.pays > row.quote + 0.5 ? 'bad' : ''}"><b>${rs(row.pays)}</b>${row.pays > row.quote + 0.5 ? '!' : ''}${row.topUp > 0.5 ? `<br><span class="muted">+${rs(row.topUp)} reserve</span>` : ''}</td>`;
      return `<tr><td>${label(m.id)}</td>${cells}${day}</tr>`;
    }).join('');
    return `<h3>${title}</h3><div class="wide"><table class="tight"><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
  };

  const brokenPlain = plain.s.rows.filter((x) => x.shown && x.pays > x.quote + 0.5).length;
  const rosePlain = plain.steps.some((s) => s.quotes.some((q) => q.rose));
  $('replay').innerHTML = `<p>Seed ${seed}. A tempo carries ${Math.round(trip.anchor.weightKg)} kg from ${place(trip.anchor.origin)} to ${place(trip.anchor.dest)}. Pledges arrive in this order:</p><ol>${pledgeList}</ol>
    ${stepTable(plain, 'Plain re-split (what a marketplace typically does): everyone re-shares the cost, assuming everyone shows')}
    <p class="muted">Each column is the promise after that pledge. ${rosePlain ? '↑ marks a promise that went up when someone joined. ' : ''}${brokenPlain ? `! On the day, ${brokenPlain} people who did show up are asked to pay more than they were promised.` : ''}</p>
    ${stepTable(seqAll, 'Sequential rule, but assuming everyone shows (no reserve)')}
    <p class="muted">No promise goes up at a join. ${seqAll.steps.some((x) => x.decision === 'reject') ? '✗ marks a pledge refused because it would have raised earlier promises. ' : ''}${seqAll.s.rows.some((x) => x.shown && x.pays > x.quote + 0.5) ? `! But on the day a no-show pushes the real rate to ${pct(Math.max(0, seqAll.s.r), 0)} against a promise of ${pct(seqAll.s.Q, 0)}, so people who did show are asked to pay more than promised.` : ''}</p>
    ${stepTable(ours, 'Backhaul: sequential rule + promise from each person\'s record + reserve')}
    <p class="muted">No promise goes up when someone joins. On the day the realised rate is ${pct(Math.max(0, ours.s.r), 0)} against a promise of ${pct(ours.s.Q, 0)}. ${ours.s.needsTopUp ? `The reserve pays ${rs(ours.s.reserveRs)}.` : 'Nobody needs a top-up, so the reserve pays nothing.'} Driver payout ${rs(ours.s.D)}.</p>`;
}

async function main() {
  let R;
  try { R = await (await fetch('app/results.json', { cache: 'no-store' })).json(); } catch { $('mainTable').textContent = 'Could not load results.json.'; return; }
  $('meta').textContent = `${R.trips} synthetic trips (seeds ${R.seeds}) · generated ${R.generated.slice(0, 10)} by \`npm run harness\` · ${R.label}`;
  const order = ['anchor_only', 'plain', 'seq_full', 'seq_pooled', 'ours', 'oracle'];
  const P = R.main.policies;
  $('mainTable').innerHTML = `<table class="tight"><thead><tr><th>Rule</th><th class="num">Ceiling heard when joining</th><th class="num">Final ceiling</th><th class="num">Saving paid</th><th class="num">Promise needs top-up</th><th class="num">Top-up cost</th><th class="num">Earlier fare rose</th></tr></thead><tbody>${order.map((k) => {
    const r = P[k];
    return `<tr class="${k === 'ours' ? 'ours' : ''}"><td>${r.short}</td><td class="num">${r.heardSaving === null ? '·' : pct(r.heardSaving)}</td><td class="num">${pct(r.promisedSaving)}</td><td class="num">${pct(r.realisedSaving)}</td><td class="num ${r.tripsNeedingTopUp > 0.1 ? 'bad' : ''}">${pct(r.tripsNeedingTopUp)}</td><td class="num">${pct(r.topUpShareOfPayout)}</td><td class="num ${r.tripsWhereEarlierFareRose > 0 ? 'bad' : ''}">${pct(r.tripsWhereEarlierFareRose)}</td></tr>`;
  }).join('')}</tbody></table>
  <p class="muted">Ceiling heard when joining: what a joiner is told at the moment they pledge. Final ceiling: what everyone's ceiling has fallen to after the last pledge (includes the anchor). Saving paid: what people who showed actually paid, against their solo fare. Top-up cost is a share of driver payout.</p>
  <div class="meters"><div class="meter"><div class="v">0 → ${P.ours.loadsCarriedPerTrip.toFixed(1)}</div><div class="k">extra loads carried per trip</div></div><div class="meter"><div class="v">0 → ${pct(P.ours.returnLegLoadedKmShare, 0)}</div><div class="k">return km carrying goods</div></div><div class="meter"><div class="v">${pct(P.anchor_only.vehicleUtilisation, 0)} → ${pct(P.ours.vehicleUtilisation, 0)}</div><div class="k">vehicle fill (kg-km)</div></div></div>`;
  $('readout').innerHTML = `<ul>
    <li>Filling the return leg is what cuts cost: any sharing rule carries the same loads here. The rules differ in what they <b>promise</b> and whether the promise holds.</li>
    <li>Rules that assume everyone shows print final ceilings of about ${pct(P.plain.promisedSaving, 0)} but need a top-up in ${pct(P.plain.tripsNeedingTopUp, 0)} of trips. Without a reserve, that is a broken promise.</li>
    <li>Backhaul prints a lower ceiling (${pct(P.ours.heardSaving, 0)} at the moment of joining, ${pct(P.ours.promisedSaving, 0)} once the tempo has filled), people actually pay about the same saving (${pct(P.ours.realisedSaving, 0)}), and the reserve tops up in ${pct(P.ours.tripsNeedingTopUp)} of trips at a cost of ${pct(P.ours.topUpShareOfPayout)} of driver payout.</li>
    <li>Personal records beat one pooled rate by ${(100 * (P.ours.promisedSaving - P.seq_pooled.promisedSaving)).toFixed(1)} points of promised saving. Knowing true rates (oracle) would add ${(100 * (P.oracle.promisedSaving - P.ours.promisedSaving)).toFixed(1)} more: the gap is the value of a longer record (section 3).</li>
  </ul>`;
  $('sensTable').innerHTML = `<table class="tight"><thead><tr><th>Setting</th><th>Rule</th><th class="num">Ceiling heard when joining</th><th class="num">Final ceiling</th><th class="num">Saving paid</th><th class="num">Promise needs top-up</th><th class="num">Top-up cost</th></tr></thead><tbody>${R.sensitivity.map((s) => ['seq_full', 'ours', 'oracle'].map((k) => {
    const r = s.policies[k];
    return `<tr class="${k === 'ours' ? 'ours' : ''}"><td>${s.label}</td><td>${r.short}</td><td class="num">${r.heardSaving === null ? '·' : pct(r.heardSaving)}</td><td class="num">${pct(r.promisedSaving)}</td><td class="num">${pct(r.realisedSaving)}</td><td class="num">${pct(r.tripsNeedingTopUp)}</td><td class="num">${pct(r.topUpShareOfPayout)}</td></tr>`;
  }).join('')).join('')}</tbody></table>`;
  const biz = () => {
    const o = P.ours; const days = Math.max(0, Number($('bDays').value) || 0); const fee = Math.min(100, Math.max(0, Number($('bFee').value) || 0)) / 100;
    const row = (k, v, note) => `<tr><td>${k}</td><td class="num"><b>${rs(v)}</b></td><td class="muted">${note}</td></tr>`;
    $('biz').innerHTML = `<table class="tight"><tbody>
      ${row('Shippers keep (saving vs hiring alone, after the fee)', o.shipperSavingRsPerTrip * (1 - fee) * days, `${rs(o.shipperSavingRsPerTrip)} saved per trip on average`)}
      ${row('Dispatcher earns', o.shipperSavingRsPerTrip * fee * days, `${Math.round(fee * 100)}% of the saving`)}
      ${row('Driver is paid extra', (o.driverPayoutRs - o.anchorOnlyPayoutRs) * days, `${rs(o.anchorOnlyPayoutRs)} → ${rs(o.driverPayoutRs)} per day; covers the extra km and stops`)}
      ${row('Reserve pays out', o.reserveRsPerTrip * days, `${rs(o.reserveRsPerTrip)} per trip on average; a small levy covers it`)}
    </tbody></table><p class="muted">Not a forecast: real volumes, fares and willingness to pay must come from a pilot.</p>`;
  };
  $('bDays').oninput = biz; $('bFee').oninput = biz; biz();
  market(P.ours);
  if (R.replaySeed !== null) replay(R.replaySeed); else $('replay').textContent = 'No replay trip was selected by the harness.';
  try { renderGuarantee(await (await fetch('app/guarantee.json', { cache: 'no-store' })).json()); } catch { $('dialSec').textContent = 'Could not load guarantee.json.'; }
}

function market(o) {
  const calc = () => {
    const v = Math.max(0, Number($('mVeh').value) || 0); const sh = Math.min(100, Math.max(0, Number($('mShare').value) || 0)) / 100; const fee = Math.min(100, Math.max(0, Number($('mFee').value) || 0)) / 100;
    const trips = v * sh;
    const row = (k, val, note) => `<tr><td>${k}</td><td class="num"><b>${val}</b></td><td class="muted">${note}</td></tr>`;
    $('mOut').innerHTML = `<table class="tight"><tbody>
      ${row('Tempo days Backhaul would serve per day', Math.round(trips).toLocaleString('en-IN'), `${v.toLocaleString('en-IN')} × ${Math.round(sh * 100)}%`)}
      ${row('Shippers keep per day', rs(trips * o.shipperSavingRsPerTrip * (1 - fee)), `${rs(o.shipperSavingRsPerTrip)} saved per tempo day, from the simulation's synthetic demand`)}
      ${row('Dispatchers earn per day', rs(trips * o.shipperSavingRsPerTrip * fee), `${Math.round(fee * 100)}% of the saving`)}
      ${row('Drivers are paid extra per day', rs(trips * (o.driverPayoutRs - o.anchorOnlyPayoutRs)), 'extra km and stops, paid by the shippers who ride')}
    </tbody></table>`;
  };
  for (const id of ['mVeh', 'mShare', 'mFee']) $(id).oninput = calc;
  calc();
}

function renderGuarantee(G) {
  const d = G.defaults;
  const dialRows = G.dial.map((r) => `<tr class="${r.eps === d.epsilon ? 'ours' : ''}"><td>${pct(r.eps, 0)}${r.eps === d.epsilon ? ' · default' : ''}</td><td class="num">${pct(r.heard)}</td><td class="num">${pct(r.promised)}</td><td class="num">${pct(r.paid)}</td><td class="num">${pct(r.topUpTrips)}</td><td class="num">${rs(r.outflow)}</td><td class="num">${pct(r.outflowShare)}</td><td class="num">${r.coverRatio ? `${r.coverRatio.toFixed(1)}×` : '·'}</td></tr>`).join('');
  const worldRows = G.worlds.map((w) => [['5%', w.cautious], [pct(d.epsilon, 0), w.bold]].map(([lab, r]) => `<tr class="${lab !== '5%' && w.label.startsWith('Day') ? 'ours' : ''}"><td>${w.label}</td><td class="num">${lab}</td><td class="num ${r.heard < 0.12 ? 'bad' : ''}">${pct(r.heard)}</td><td class="num">${pct(r.firstHeard)}</td><td class="num">${pct(r.promised)}</td><td class="num">${pct(r.paid)}</td><td class="num">${pct(r.topUpTrips)}</td><td class="num">${pct(r.outflowShare)}</td></tr>`).join('')).join('');
  const kapRows = G.kappa.map((r) => `<tr class="${r.kappa === d.kappa ? 'ours' : ''}"><td>${r.kappa === 0 ? 'off' : r.kappa}</td><td class="num">${pct(r.pledgeShare)} (${pct(r.pledgeReliable)} / ${pct(r.pledgeFlaky)})</td><td class="num">${rs(r.forfeit)}</td><td class="num">${r.coverRatio ? `${r.coverRatio.toFixed(1)}×` : '·'}</td><td class="num">${r.kappa === 0 ? '·' : pct(r.tripCovered, 0)}</td><td class="num">${pct(r.griefShare)}</td><td class="num">${rs(r.griefWorst)}</td></tr>`).join('');
  const sensRows = G.sensitivity.map((r) => `<tr><td>${r.label}</td><td class="num">${pct(r.heard)}</td><td class="num">${pct(r.promised)}</td><td class="num">${pct(r.paid)}</td><td class="num">${pct(r.topUpTrips)}</td><td class="num">${pct(r.outflowShare)}</td></tr>`).join('');
  const day1 = G.worlds[3];
  $('dialSec').innerHTML = `<p class="muted">${G.label} ${G.trips} trips per row. <span class="lbl">SIMULATED</span></p>
    <h3>A · The guarantee dial: what a bolder promise buys and costs</h3>
    <p>ε is how often we accept that the reserve tops a promise up. <b>Whoever shows up pays at most their promise at every setting</b> (tested at 5%, 25% and 50%). The saving people actually pay barely moves; the ceiling we are willing to print does.</p>
    <div class="wide"><table class="tight"><thead><tr><th>ε</th><th class="num">Ceiling heard when joining</th><th class="num">Final ceiling</th><th class="num">Saving paid</th><th class="num">Reserve tops up in</th><th class="num">Reserve pays / trip</th><th class="num">…% of payout</th><th class="num">Forfeits ÷ outflow</th></tr></thead><tbody>${dialRows}</tbody></table></div>
    <h3>B · The result that hurts: day one, and a flaky crowd</h3>
    <p>With nobody on record, a cautious 5% promise tells a neighbour <b class="warn">${pct(day1.cautious.heard, 0)} off</b> when they pledge. The very first pledge on an empty tempo hears the solo fare unless their record is strong. The dial lifts day one to <b>${pct(day1.bold.heard, 0)}</b> (${pct(day1.bold.promised, 0)} once the tempo fills); the price is a reserve called more often when the crowd is flaky.</p>
    <div class="wide"><table class="tight"><thead><tr><th>World</th><th class="num">ε</th><th class="num">Heard when joining</th><th class="num">First pledge hears</th><th class="num">Final ceiling</th><th class="num">Saving paid</th><th class="num">Reserve tops up in</th><th class="num">…% of payout</th></tr></thead><tbody>${worldRows}</tbody></table></div>
    <h3>C · Show-up pledge: reliability replaces cash</h3>
    <p>Each joiner posts a refundable pledge of κ × (1 − their show-up belief) × solo fare. It is returned if they come and kept by the reserve if they do not. Reliable people post little. <b>Measured here:</b> every day the reserve had to top up was a day somebody did not show, so forfeits and gaps arrive together; on average the forfeits pay for the reserve several times over, but trip by trip they cover the gap only in the share shown. <b>Not measured:</b> whether people accept a pledge, or whether it changes who shows. A determined saboteur who pledges and stays away can cost the reserve more than their pledge in the share of cases shown, up to the worst case shown.</p>
    <div class="wide"><table class="tight"><thead><tr><th>κ</th><th class="num">Pledge, % of fare (reliable / flaky)</th><th class="num">Forfeits / trip</th><th class="num">Forfeits ÷ outflow</th><th class="num">Top-up trips covered by their own forfeits</th><th class="num">Lone saboteur out-costs their pledge</th><th class="num">Worst case</th></tr></thead><tbody>${kapRows}</tbody></table></div>
    <h3>D · If our assumed numbers are wrong</h3>
    <div class="wide"><table class="tight"><thead><tr><th>Input changed</th><th class="num">Heard when joining</th><th class="num">Final ceiling</th><th class="num">Saving paid</th><th class="num">Reserve tops up in</th><th class="num">…% of payout</th></tr></thead><tbody>${sensRows}</tbody></table></div>
    <p class="muted">The base fee is taken from a public price page (approximate). The two readings of the outstation examples barely move the result; the <b>stop fee</b> and the <b>vehicle size</b> do, and both are assumed.</p>`;
}

main();
