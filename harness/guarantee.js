// The guarantee dial and the show-up pledge, measured. SIMULATED: real Kolar roads, synthetic demand.
// Run: node harness/guarantee.js   -> writes RESULTS_GUARANTEE.md and app/guarantee.json
//
// Questions, in order:
//  1. What does a bolder promise (larger epsilon) buy, and what does the reserve pay for it?
//  2. Does the reserve get called on days when nobody missed? (If not, forfeits and gaps arrive together.)
//  3. Do forfeited pledges pay for the reserve, on average and trip by trip?
//  4. Can one person who deliberately stays away cost the reserve more than their own pledge?
//  5. How much of this depends on who the people are (day one, all flaky, all reliable) and on the assumed inputs?
import { writeFileSync } from 'node:fs';
import { makeContext, DEFAULT_SETTINGS } from '../engine/model.js';
import { startTrip, tryJoin, settle, sequentialPolicy } from '../engine/fare.js';
import { belief } from '../engine/ledger.js';
import { mulberry32 } from '../engine/rng.js';
import { makeTrip } from './scenarios.js';

const N = Number(process.env.N || 2000);
const SEED0 = 1000;
const MAIN = { reliableShare: 0.5 };
const pct = (x, d = 1) => `${(100 * x).toFixed(d)}%`;
const rs = (x, d = 0) => `₹${x.toFixed(d)}`;
const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const quant = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; };

function oneTrip(trip, settings) {
  const ctx = makeContext({ corridor: trip.corridor, anchor: trip.anchor, settings });
  const pol = sequentialPolicy((pid) => belief(trip.people[pid]));
  let st = startTrip(ctx);
  let joinQ = 0; let joinSolo = 0; let firstHeard = null;
  for (const L of trip.loads) {
    const r = tryJoin(ctx, st, L, pol); st = r.state;
    if (r.decision !== 'reject') { joinQ += r.quote; joinSolo += r.solo; if (firstHeard === null) firstHeard = 1 - r.quote / r.solo; }
  }
  const joiners = st.members.filter((m) => m.kind !== 'anchor');
  const shownIds = new Set(joiners.filter((m) => trip.people[m.load.personId].showsToday).map((m) => m.id));
  const s = settle(ctx, st, shownIds, { reserve: true });
  const soloAll = st.members.reduce((a, m) => a + m.solo, 0);
  const quoteAll = st.members.reduce((a, m) => a + m.quote, 0);
  const shownRows = s.rows.filter((x) => x.shown);
  const soloShown = shownRows.reduce((a, x) => a + x.solo, 0);
  const paidShown = shownRows.reduce((a, x) => a + x.pays, 0);
  const gap = s.reserveRs > 1e-6 ? s.reserveRs : 0;
  // Griefing: exactly one joiner stays away, everyone else shows.
  const grief = joiners.map((m) => {
    const all = new Set(joiners.map((x) => x.id)); all.delete(m.id);
    const g = settle(ctx, st, all, { reserve: true }).reserveRs;
    return { gap: g > 1e-6 ? g : 0, token: m.token };
  });
  return {
    n: joiners.length, noShow: joiners.length - shownIds.size, gap, forfeit: s.forfeitRs, D: s.D,
    promised: 1 - quoteAll / soloAll, heard: joinSolo > 0 ? 1 - joinQ / joinSolo : null, firstHeard, paid: soloShown > 0 ? 1 - paidShown / soloShown : 0,
    tokenShare: joiners.map((m) => m.token / m.solo), reliable: joiners.map((m) => trip.people[m.load.personId].pTrue > 0.9),
    newcomer: joiners.map((m) => (trip.people[m.load.personId].pledged === 0)), grief,
  };
}

function drawdown(net, rng) {
  const idx = net.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  let bal = 0; let low = 0;
  for (const i of idx) { bal += net[i]; if (bal < low) low = bal; }
  return -low;
}

function cell(opts, settings, n = N) {
  const rows = [];
  for (let i = 0; i < n; i++) rows.push(oneTrip(makeTrip(SEED0 + i, opts), settings));
  const top = rows.filter((r) => r.gap > 0);
  const gr = rows.flatMap((r) => r.grief);
  const loss = gr.map((g) => g.gap - g.token);
  const net = rows.map((r) => r.forfeit - r.gap);
  const dd = []; for (let rep = 0; rep < 300; rep++) dd.push(drawdown(net, mulberry32(7000 + rep)));
  const tok = rows.flatMap((r) => r.tokenShare.map((t, j) => ({ t, rel: r.reliable[j], nc: r.newcomer[j] })));
  return {
    trips: rows.length, eps: settings.epsilon ?? DEFAULT_SETTINGS.epsilon, joinersPerTrip: mean(rows.map((r) => r.n)),
    promised: mean(rows.map((r) => r.promised)), paid: mean(rows.map((r) => r.paid)),
    heard: mean(rows.filter((r) => r.heard !== null).map((r) => r.heard)), firstHeard: mean(rows.filter((r) => r.firstHeard !== null).map((r) => r.firstHeard)),
    noShowTrips: rows.filter((r) => r.noShow > 0).length / rows.length,
    topUpTrips: top.length / rows.length,
    topUpAlsoNoShow: top.length ? top.filter((r) => r.noShow > 0).length / top.length : null,
    outflow: mean(rows.map((r) => r.gap)), outflowShare: mean(rows.map((r) => r.gap / r.D)),
    forfeit: mean(rows.map((r) => r.forfeit)),
    coverRatio: mean(rows.map((r) => r.gap)) > 0 ? mean(rows.map((r) => r.forfeit)) / mean(rows.map((r) => r.gap)) : null,
    tripCovered: top.length ? top.filter((r) => r.forfeit >= r.gap - 1e-9).length / top.length : null,
    floatP95: quant(dd, 0.95),
    pledgeShare: mean(tok.map((x) => x.t)), pledgeReliable: mean(tok.filter((x) => x.rel).map((x) => x.t)), pledgeFlaky: mean(tok.filter((x) => !x.rel).map((x) => x.t)),
    griefShare: gr.length ? loss.filter((x) => x > 0).length / gr.length : 0,
    griefWorst: Math.max(0, ...loss), griefP99: quant(loss, 0.99), griefMeanGap: mean(gr.map((g) => g.gap)), griefMeanToken: mean(gr.map((g) => g.token)),
  };
}

const D = DEFAULT_SETTINGS;
const t0 = Date.now();
const out = { generated: new Date().toISOString(), label: 'SIMULATED: real Kolar villages and road distances, synthetic demand, assumed inputs. Not a measurement of any real person or trip.', trips: N, defaults: { epsilon: D.epsilon, kappa: D.token.kappa, rate: D.rate, vehicle: D.vehicle } };

// 1-3. The dial
out.dial = [0.05, 0.1, 0.15, 0.25, 0.35].map((eps) => cell(MAIN, { epsilon: eps }));
// pledge strength at the default epsilon
out.kappa = [0, 0.1, 0.25, 0.5, 1].map((k) => ({ kappa: k, ...cell(MAIN, { token: { kappa: k } }, N) }));
// 5. worlds
const worlds = [['Half reliable, half flaky (main)', MAIN], ['Everyone reliable (95%)', { reliableShare: 1 }], ['Everyone flaky (55%)', { reliableShare: 0 }], ['Day one: nobody has a record yet', { reliableShare: 0.5, historyMin: 0, historyMax: 0 }]];
out.worlds = worlds.map(([label, opts]) => ({ label, cautious: cell(opts, { epsilon: 0.05 }, N), bold: cell(opts, {}, N) }));
// assumed-input sensitivity at the default epsilon
const sens = [
  ['Default: ₹230 + ₹16/km, ₹40/stop, 1000 kg', {}],
  ['Porter fit if its km are one-way: ₹230 + ₹12.4/km', { rate: { baseRs: 230, perKmRs: 12.4 } }],
  ['Porter fit if its km are round-trip: ₹230 + ₹24.7/km', { rate: { baseRs: 230, perKmRs: 24.7 } }],
  ['Porter "fare from" for Bangalore to Kolar, ₹2,000 for 66 km: ₹230 + ₹26.8/km', { rate: { baseRs: 230, perKmRs: 26.8 } }],
  ['Stop fee ₹0', { rate: { stopFeeRs: 0 } }],
  ['Stop fee ₹80', { rate: { stopFeeRs: 80 } }],
  ['Vehicle 750 kg (the Tata Ace on Porter\'s page)', { vehicle: { capacityKg: 750 } }],
];
out.sensitivity = sens.map(([label, s]) => ({ label, ...cell(MAIN, s, N) }));
out.runtimeSec = (Date.now() - t0) / 1000;
writeFileSync('app/guarantee.json', JSON.stringify(out, null, 2));

const main = out.dial.find((r) => r.eps === D.epsilon);
let md = `# RESULTS: the guarantee dial and the show-up pledge\n\n**Label: SIMULATED.** Real Kolar villages and road distances (OpenStreetMap + OSRM); synthetic demand; ASSUMED rate card and reliability mix; ${N} trips per cell, seeds from ${SEED0}. Regenerate with \`npm run harness\`. Generated ${out.generated}.\n\n`;
md += `Defaults now: guarantee dial ε = ${pct(D.epsilon, 0)}, pledge strength κ = ${D.token.kappa}, base fee ₹${D.rate.baseRs} (CITED-APPROX), ₹${D.rate.perKmRs}/km, ₹${D.rate.stopFeeRs}/stop (ASSUMED).\n\n`;
md += `## 1. The dial: what a bolder promise buys and what it costs\n\nε is the share of trips where we accept that the reserve tops a promise up. Whoever shows up pays at most their quote at every ε (tested at 5%, 25% and 50%); ε moves the printed promise and what the reserve costs. "Saving paid" is what people actually paid on the day against their solo fare.\n\n`;
md += '| ε | Ceiling heard when joining | Final ceiling after the last pledge (everyone) | Saving actually paid | Trips where the reserve tops up | Reserve pays per trip | …as % of driver payout | Pledges forfeited per trip | Forfeits ÷ reserve outflow | Reserve seed float needed (p95) |\n|---|---|---|---|---|---|---|---|---|---|\n';
for (const r of out.dial) md += `| ${pct(r.eps, 0)}${r.eps === D.epsilon ? ' (default)' : ''} | ${pct(r.heard)} | ${pct(r.promised)} | ${pct(r.paid)} | ${pct(r.topUpTrips)} | ${rs(r.outflow, 1)} | ${pct(r.outflowShare)} | ${rs(r.forfeit)} | ${r.coverRatio ? `${r.coverRatio.toFixed(1)}×` : 'n/a'} | ${rs(r.floatP95)} |\n`;
md += `\nReading it: the saving people actually pay barely moves (about ${pct(out.dial[0].paid, 0)} to ${pct(out.dial[out.dial.length - 1].paid, 0)}); what moves is the ceiling we are willing to print. The ceiling a neighbour hears at the moment they pledge is ${pct(out.dial[0].heard, 0)} at ε = 5% and ${pct(main.heard, 0)} at ε = ${pct(D.epsilon, 0)}; the very first pledge on an empty tempo hears ${pct(out.dial[0].firstHeard, 0)} and ${pct(main.firstHeard, 0)} (the solo fare unless their record is strong), and every ceiling only falls from there. The price of the bigger promise is the reserve: ${rs(main.outflow, 1)} per trip (${pct(main.outflowShare)} of driver payout) at the default.\n\n"Reserve seed float" is how far the reserve's balance dips below its start, in 95% of 300 random orderings of these trips, when forfeits come in and top-ups go out (default pledge strength).\n\n`;
md += `## 2. Do forfeits and top-ups arrive together?\n\nAt every ε above, **${pct(Math.min(...out.dial.map((r) => r.topUpAlsoNoShow ?? 1)), 0)} of the trips where the reserve had to top up were trips where somebody did not show**. So forfeits and gaps arrive on the same trip. Whether that trip's forfeits are *enough* is a separate question: see the "own forfeits cover the gap" column in section 3. This is a measured property of these synthetic days (it is tested on 1,500 days in \`tests/token.test.js\`), not a theorem.\n\n`;
md += `## 3. Pledge strength κ (pledge = κ × (1 − belief) × solo fare), at ε = ${pct(D.epsilon, 0)}\n\n| κ | Average pledge, % of solo fare (reliable / flaky) | Forfeits per trip | Forfeits ÷ reserve outflow | Top-up trips whose own forfeits cover the gap | Lone no-show costs the reserve more than their pledge, in | Worst single case |\n|---|---|---|---|---|---|---|\n`;
for (const r of out.kappa) md += `| ${r.kappa} | ${pct(r.pledgeShare)} (${pct(r.pledgeReliable)} / ${pct(r.pledgeFlaky)}) | ${rs(r.forfeit)} | ${r.coverRatio ? `${r.coverRatio.toFixed(1)}×` : 'n/a'} | ${r.tripCovered === null ? 'n/a' : pct(r.tripCovered, 0)} | ${pct(r.griefShare)} of cases | ${rs(r.griefWorst)} |\n`;
md += `\nOn average the forfeits pay for the reserve several times over, but trip by trip they only do so for the share of top-up trips shown; the rest is paid out of the pool. The last two columns are the attack test: one person pledges and stays away while everyone else shows. A pledge does **not** stop a determined saboteur: in the cases where the gap exceeds their pledge the reserve loses the difference, at most the "worst single case" here. What limits it is the record: every no-show lowers that person's belief, which raises their next pledge and shrinks what they can be promised. That feedback is **not simulated** here.\n\n`;
md += `## 4. Who the people are, and the day-one problem\n\n| World | ε | Ceiling heard when joining | First pledge hears | Final ceiling (everyone) | Saving actually paid | Reserve tops up in | Reserve pays, % of payout |\n|---|---|---|---|---|---|---|---|\n`;
for (const w of out.worlds) for (const [lab, r] of [['5%', w.cautious], [pct(D.epsilon, 0), w.bold]]) md += `| ${w.label} | ${lab} | ${pct(r.heard)} | ${pct(r.firstHeard)} | ${pct(r.promised)} | ${pct(r.paid)} | ${pct(r.topUpTrips)} | ${pct(r.outflowShare)} |\n`;
md += `\n**The result that hurts:** on day one, when nobody has a record, a cautious 5% promise tells a neighbour ${pct(out.worlds[3].cautious.heard, 0)} off the solo fare at the moment they pledge: not enough to make anyone switch. With a flaky crowd it is ${pct(out.worlds[2].cautious.heard, 0)}. The dial is what makes day one worth launching (${pct(out.worlds[3].bold.heard, 0)} at ${pct(D.epsilon, 0)}, rising to ${pct(out.worlds[3].bold.promised, 0)} for everyone once the tempo fills), at a reserve cost of ${pct(out.worlds[3].bold.outflowShare)} of payout in that world. The price of that is a reserve that is called more often when the crowd is flaky: ${pct(out.worlds[2].bold.topUpTrips, 0)} of trips and ${pct(out.worlds[2].bold.outflowShare)} of payout.\n\n`;
md += `## 5. Does it hold if our assumed numbers are wrong?\n\nMain world, ε = ${pct(D.epsilon, 0)}, ${N} trips each.\n\n| Input changed | Ceiling heard when joining | Final ceiling (everyone) | Saving actually paid | Reserve tops up in | Reserve pays, % of payout |\n|---|---|---|---|---|---|\n`;
for (const r of out.sensitivity) md += `| ${r.label} | ${pct(r.heard)} | ${pct(r.promised)} | ${pct(r.paid)} | ${pct(r.topUpTrips)} | ${pct(r.outflowShare)} |\n`;
md += `\nThe three readings of Porter's outstation fares (the page does not state its billing basis, and its own listings disagree: Ramanagara is 62 km from ₹1,752 in one place and 48 km from ₹1,300 in another) barely move the result. The **stop fee** and the **vehicle size** do: both are assumed and need a real number from a driver.\n\n## Not claimed\n\n- Nothing here says people will post a pledge, or that a pledge changes whether they show. The simulation holds each person's true show-up rate fixed.\n- How a pledge is held (UPI, a dispatcher's ledger, a credit against the next fare) is not built.\n- Demand, reliability mix, deadlines and the rate card are assumptions, not measurements of Kolar.\n\nRuntime ${out.runtimeSec.toFixed(1)} s.\n`;
writeFileSync('RESULTS_GUARANTEE.md', md);
console.log(md);
