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
  $('mainTable').innerHTML = `<table class="tight"><thead><tr><th>Rule</th><th class="num">Promised saving</th><th class="num">Saving paid</th><th class="num">Promise needs top-up</th><th class="num">Top-up cost</th><th class="num">Earlier fare rose</th></tr></thead><tbody>${order.map((k) => {
    const r = P[k];
    return `<tr class="${k === 'ours' ? 'ours' : ''}"><td>${r.short}</td><td class="num">${pct(r.promisedSaving)}</td><td class="num">${pct(r.realisedSaving)}</td><td class="num ${r.tripsNeedingTopUp > 0.1 ? 'bad' : ''}">${pct(r.tripsNeedingTopUp)}</td><td class="num">${pct(r.topUpShareOfPayout)}</td><td class="num ${r.tripsWhereEarlierFareRose > 0 ? 'bad' : ''}">${pct(r.tripsWhereEarlierFareRose)}</td></tr>`;
  }).join('')}</tbody></table>
  <p class="muted">Top-up cost is a share of driver payout. Saving is against each load's solo fare.</p>
  <div class="meters"><div class="meter"><div class="v">0 → ${P.ours.loadsCarriedPerTrip.toFixed(1)}</div><div class="k">extra loads carried per trip</div></div><div class="meter"><div class="v">0 → ${pct(P.ours.returnLegLoadedKmShare, 0)}</div><div class="k">return km carrying goods</div></div><div class="meter"><div class="v">${pct(P.anchor_only.vehicleUtilisation, 0)} → ${pct(P.ours.vehicleUtilisation, 0)}</div><div class="k">vehicle fill (kg-km)</div></div></div>`;
  $('readout').innerHTML = `<ul>
    <li>Filling the return leg is what cuts cost: any sharing rule carries the same loads here. The rules differ in what they <b>promise</b> and whether the promise holds.</li>
    <li>Rules that assume everyone shows promise about ${pct(P.plain.promisedSaving, 0)} but need a top-up in ${pct(P.plain.tripsNeedingTopUp, 0)} of trips. Without a reserve, that is a broken promise.</li>
    <li>Backhaul promises less (${pct(P.ours.promisedSaving, 0)}), pays out about the same saving (${pct(P.ours.realisedSaving, 0)}), and needs a top-up in ${pct(P.ours.tripsNeedingTopUp)} of trips at a cost of ${pct(P.ours.topUpShareOfPayout)} of driver payout.</li>
    <li>Personal records beat one pooled rate by ${(100 * (P.ours.promisedSaving - P.seq_pooled.promisedSaving)).toFixed(1)} points of promised saving. Knowing true rates (oracle) would add ${(100 * (P.oracle.promisedSaving - P.ours.promisedSaving)).toFixed(1)} more: the gap is the value of a longer record (section 3).</li>
  </ul>`;
  $('sensTable').innerHTML = `<table class="tight"><thead><tr><th>Setting</th><th>Rule</th><th class="num">Promised saving</th><th class="num">Saving paid</th><th class="num">Promise needs top-up</th><th class="num">Top-up cost</th></tr></thead><tbody>${R.sensitivity.map((s) => ['seq_full', 'ours', 'oracle'].map((k) => {
    const r = s.policies[k];
    return `<tr class="${k === 'ours' ? 'ours' : ''}"><td>${s.label}</td><td>${r.short}</td><td class="num">${pct(r.promisedSaving)}</td><td class="num">${pct(r.realisedSaving)}</td><td class="num">${pct(r.tripsNeedingTopUp)}</td><td class="num">${pct(r.topUpShareOfPayout)}</td></tr>`;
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
  if (R.replaySeed !== null) replay(R.replaySeed); else $('replay').textContent = 'No replay trip was selected by the harness.';
}

main();
