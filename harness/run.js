// Replay harness: every policy sees the same synthetic trips and the same show-ups.
// Run: node harness/run.js   -> writes RESULTS.md and app/results.json
import { writeFileSync } from 'node:fs';
import { makeContext, plan, payout } from '../engine/model.js';
import { startTrip, tryJoin, settle, sequentialPolicy, PLAIN_POLICY } from '../engine/fare.js';
import { belief } from '../engine/ledger.js';
import { DEFAULT_SETTINGS } from '../engine/model.js';
import { makeTrip, SCENARIO_ASSUMPTIONS } from './scenarios.js';

const N = Number(process.env.N || 2000);
const SEED0 = 1000;

const POLICIES = [
  { key: 'anchor_only', short: 'Empty return (no sharing)', name: 'Anchor only (tempo returns empty)', kind: 'none' },
  { key: 'plain', short: 'Plain re-split', name: 'Plain re-split, assumes everyone shows', kind: 'plain', reserve: false },
  { key: 'seq_full', short: 'Sequential, assumes all show', name: 'Sequential rule, assumes everyone shows', kind: 'seq', belief: 'one', reserve: false },
  { key: 'seq_pooled', short: 'Sequential + pooled rate + reserve', name: 'Sequential rule + one pooled show-up rate + reserve', kind: 'seq', belief: 'pooled', reserve: true },
  { key: 'ours', short: 'Backhaul', name: 'Backhaul: sequential rule + personal show-up record + reserve', kind: 'seq', belief: 'personal', reserve: true },
  { key: 'oracle', short: 'Oracle (true rates, not achievable)', name: 'Oracle: true show-up rates known (not achievable)', kind: 'seq', belief: 'true', reserve: true },
];

function pooledRate(trips) {
  let s = 0; let c = 0;
  for (const t of trips) for (const p of Object.values(t.people)) { s += belief(p); c++; }
  return s / c;
}

function runPolicy(trip, pol, pooled) {
  const ctx = makeContext({ corridor: trip.corridor, anchor: trip.anchor });
  let st = startTrip(ctx);
  const anchorPlan = plan(ctx, []);
  const anchorD = payout(ctx, anchorPlan, 0);
  if (pol.kind === 'none') {
    return { admitted: 0, carried: 0, promisedSaving: 0, realisedSaving: 0, needsTopUp: false, topUpShare: 0, earlierRose: false,
      utilisation: anchorPlan.utilisation, returnLoaded: anchorPlan.returnLoadedShare, km: anchorPlan.km, D: anchorD, anchorD, kinds: {} };
  }
  const beliefFn = pol.kind === 'plain' ? () => 1
    : pol.belief === 'one' ? () => 1
    : pol.belief === 'pooled' ? () => pooled
    : pol.belief === 'personal' ? (pid) => belief(trip.people[pid])
    : (pid) => trip.people[pid].pTrue;
  const policy = pol.kind === 'plain' ? PLAIN_POLICY : sequentialPolicy(beliefFn);
  let earlierRose = false; const kinds = { shared: 0, flat: 0, reject: 0 };
  let joinQ = 0; let joinSolo = 0; let firstHeard = null;
  for (const L of trip.loads) {
    const r = tryJoin(ctx, st, L, policy);
    kinds[r.decision]++;
    if (r.decision !== 'reject') { joinQ += r.quote; joinSolo += r.solo; if (firstHeard === null) firstHeard = 1 - r.quote / r.solo; }
    if (r.earlierRose) earlierRose = true;
    st = r.state;
  }
  const shown = new Set(st.members.filter((m) => m.kind !== 'anchor' && trip.people[m.load.personId].showsToday).map((m) => m.id));
  const s = settle(ctx, st, shown, { reserve: pol.reserve });
  const committed = st.members;
  const soloAll = committed.reduce((a, m) => a + m.solo, 0);
  const quoteAll = committed.reduce((a, m) => a + m.quote, 0);
  const shownRows = s.rows.filter((x) => x.shown);
  const soloShown = shownRows.reduce((a, x) => a + x.solo, 0);
  const paidShown = shownRows.reduce((a, x) => a + x.pays, 0);
  return {
    admitted: committed.length - 1,
    carried: shown.size,
    promisedSaving: 1 - quoteAll / soloAll,
    heardSaving: joinSolo > 0 ? 1 - joinQ / joinSolo : null,
    firstHeard,
    finalJoinerSaving: joinSolo > 0 ? 1 - committed.filter((m) => m.kind !== 'anchor').reduce((a, m) => a + m.quote, 0) / joinSolo : null,
    realisedSaving: 1 - paidShown / soloShown,
    needsTopUp: s.needsTopUp,
    topUpShare: s.topUpNeededRs / s.D,
    earlierRose,
    utilisation: s.route.utilisation,
    returnLoaded: s.route.returnLoadedShare,
    km: s.route.km,
    D: s.D,
    anchorD,
    kinds,
    shipperSavingRs: soloShown - paidShown,
    reserveRs: Math.max(0, s.reserveRs),
  };
}

function summarise(rows) {
  const n = rows.length;
  const mean = (f) => rows.reduce((a, r) => a + f(r), 0) / n;
  const tripsWithJoiners = rows.filter((r) => r.admitted > 0);
  const nn = (f) => { const v = rows.map(f).filter((x) => x !== null && x !== undefined); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  return {
    trips: n,
    loadsCarriedPerTrip: mean((r) => r.carried),
    returnLegLoadedKmShare: mean((r) => r.returnLoaded),
    vehicleUtilisation: mean((r) => r.utilisation),
    promisedSaving: mean((r) => r.promisedSaving),
    heardSaving: nn((r) => r.heardSaving),
    firstHeardSaving: nn((r) => r.firstHeard),
    finalJoinerSaving: nn((r) => r.finalJoinerSaving),
    realisedSaving: mean((r) => r.realisedSaving),
    tripsNeedingTopUp: mean((r) => (r.needsTopUp ? 1 : 0)),
    topUpShareOfPayout: mean((r) => r.topUpShare),
    tripsWhereEarlierFareRose: mean((r) => (r.earlierRose ? 1 : 0)),
    driverPayoutVsAnchorOnly: mean((r) => r.D / r.anchorD - 1),
    driverPayoutRs: mean((r) => r.D),
    anchorOnlyPayoutRs: mean((r) => r.anchorD),
    shipperSavingRsPerTrip: mean((r) => r.shipperSavingRs || 0),
    reserveRsPerTrip: mean((r) => r.reserveRs || 0),
    joinersPaidFlat: tripsWithJoiners.length ? rows.reduce((a, r) => a + (r.kinds.flat || 0), 0) / rows.reduce((a, r) => a + (r.kinds.shared || 0) + (r.kinds.flat || 0) + (r.kinds.reject || 0), 0) : 0,
    joinersRefused: rows.reduce((a, r) => a + (r.kinds.reject || 0), 0) / Math.max(1, rows.reduce((a, r) => a + (r.kinds.shared || 0) + (r.kinds.flat || 0) + (r.kinds.reject || 0), 0)),
  };
}

function runSet(label, opts, n) {
  const trips = Array.from({ length: n }, (_, i) => makeTrip(SEED0 + i, opts));
  const pooled = pooledRate(trips);
  const perPolicy = {};
  const raw = {};
  for (const pol of POLICIES) {
    raw[pol.key] = trips.map((t) => runPolicy(t, pol, pooled));
    perPolicy[pol.key] = { name: pol.name, short: pol.short, ...summarise(raw[pol.key]) };
  }
  return { label, opts, pooled, perPolicy, raw, trips };
}

const t0 = Date.now();
const main = runSet('Main: half reliable (95%), half flaky (55%)', { reliableShare: 0.5 }, N);
const sens = [
  runSet('Everyone reliable (95%)', { reliableShare: 1 }, Math.floor(N / 2)),
  runSet('Everyone flaky (55%)', { reliableShare: 0 }, Math.floor(N / 2)),
  runSet('Half reliable, half flaky, but a longer record (20 to 40 past pledges each)', { reliableShare: 0.5, historyMin: 20, historyMax: 40 }, Math.floor(N / 2)),
];

// Pick a replay trip for the proof page: plain re-split raised an earlier fare, and a no-show
// broke the "assume everyone shows" promise, while Backhaul held its quote.
let replaySeed = null;
const ok = (i, needReserve) => {
  const p = main.raw.plain[i]; const f = main.raw.seq_full[i]; const o = main.raw.ours[i];
  return p.earlierRose && f.needsTopUp && o.admitted >= 2 && o.carried < o.admitted && main.trips[i].loads.length <= 4 && (!needReserve || o.needsTopUp);
};
for (const need of [true, false]) {
  if (replaySeed !== null) break;
  for (let i = 0; i < main.trips.length; i++) if (ok(i, need)) { replaySeed = main.trips[i].seed; break; }
}

const pct = (x) => `${(100 * x).toFixed(1)}%`;
const fx = (x) => x.toFixed(2);
const results = {
  generated: new Date().toISOString(),
  label: 'SIMULATED: real Kolar villages and road distances (OpenStreetMap + OSRM), synthetic demand, ASSUMED rate card. Not a measurement of any real person, app or trip.',
  trips: N,
  seeds: `${SEED0} to ${SEED0 + N - 1}`,
  settings: DEFAULT_SETTINGS,
  assumptions: SCENARIO_ASSUMPTIONS,
  pooledShowUpRate: main.pooled,
  main: { label: main.label, policies: main.perPolicy },
  sensitivity: sens.map((s) => ({ label: s.label, trips: s.trips.length, policies: { seq_full: s.perPolicy.seq_full, ours: s.perPolicy.ours, oracle: s.perPolicy.oracle } })),
  replaySeed,
  runtimeSec: (Date.now() - t0) / 1000,
};
writeFileSync('app/results.json', JSON.stringify(results, null, 2));

const order = ['anchor_only', 'plain', 'seq_full', 'seq_pooled', 'ours', 'oracle'];
let md = `# RESULTS\n\n**Label: SIMULATED.** Real villages and real road distances around Kolar, Karnataka (OpenStreetMap + OSRM); synthetic demand and ASSUMED inputs; ${N} trips, seeds ${results.seeds}. Regenerate with \`npm run harness\`. Generated ${results.generated}.\n\n`;
md += 'Every policy sees the same trips, the same pledges in the same order, and the same show-ups.\n\n';
md += '| Policy | Loads carried per trip | Return-leg km with goods on board | Vehicle fill (kg-km / capacity-km) | Ceiling heard when joining (joiners) | Final ceiling after the last pledge (everyone, incl. anchor) | Saving actually paid | Trips where the promise needs a top-up | Top-up needed, % of driver payout | Trips where an earlier fare rose at a join |\n|---|---|---|---|---|---|---|---|---|---|\n';
for (const k of order) {
  const r = main.perPolicy[k];
  md += `| ${r.name} | ${fx(r.loadsCarriedPerTrip)} | ${pct(r.returnLegLoadedKmShare)} | ${pct(r.vehicleUtilisation)} | ${r.heardSaving === null ? 'n/a' : pct(r.heardSaving)} | ${pct(r.promisedSaving)} | ${pct(r.realisedSaving)} | ${pct(r.tripsNeedingTopUp)} | ${pct(r.topUpShareOfPayout)} | ${pct(r.tripsWhereEarlierFareRose)} |\n`;
}
md += `\nHow to read it:\n\n- "Ceiling heard when joining" is what each joiner is told at the moment they pledge; the "final ceiling" is what the quotes have fallen to after the last pledge (the first joiner of an empty tempo usually hears the solo fare, and the ceiling only falls from there). "Saving actually paid" is against solo fare, for people who showed.\n- "Promise needs a top-up": on the day, the shared fare came out above what was promised. Without a reserve (rows 2 and 3) that promise is simply broken. With a reserve (rows 4 to 6) the reserve pays the difference, and the "top-up needed" column is what the reserve costs.\n- Backhaul targets a top-up in at most ${pct(DEFAULT_SETTINGS.epsilon)} of trips. Its show-up beliefs come from a short record (2 to 9 past pledges), so the realised rate can differ from the target; the table shows what actually happened.\n- The pooled rate used in row 4 is ${main.pooled.toFixed(3)} (average of everyone's record).\n- Driver payout is ${pct(main.perPolicy.ours.driverPayoutVsAnchorOnly)} above the anchor-only day under Backhaul (extra km and stops are paid).\n- Under Backhaul, ${pct(main.perPolicy.ours.joinersPaidFlat)} of pledges paid a flat add-on and ${pct(main.perPolicy.ours.joinersRefused)} were told "not on this trip".\n\n## Sensitivity: how reliable people are, and how long their record is\n\n| Setting | Policy | Ceiling heard when joining | Final ceiling (everyone) | Saving actually paid | Trips needing a top-up | Top-up, % of payout |\n|---|---|---|---|---|---|---|\n`;
for (const s of sens) for (const k of ['seq_full', 'ours', 'oracle']) {
  const r = s.perPolicy[k];
  md += `| ${s.label} | ${r.name} | ${r.heardSaving === null ? 'n/a' : pct(r.heardSaving)} | ${pct(r.promisedSaving)} | ${pct(r.realisedSaving)} | ${pct(r.tripsNeedingTopUp)} | ${pct(r.topUpShareOfPayout)} |\n`;
}
md += `\n## Assumptions (all ASSUMED)\n\n${Object.entries(SCENARIO_ASSUMPTIONS).map(([k, v]) => `- ${k}: ${v}`).join('\n')}\n- Rate card and vehicle: ${JSON.stringify(DEFAULT_SETTINGS.rate)}, ${JSON.stringify(DEFAULT_SETTINGS.vehicle)}\n\nReplay trip for the proof page: seed ${replaySeed}. Runtime ${results.runtimeSec.toFixed(1)} s.\n`;
writeFileSync('RESULTS.md', md);
console.log(md);
