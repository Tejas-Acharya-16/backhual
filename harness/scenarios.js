import { mulberry32 } from '../engine/rng.js';

// SYNTHETIC trip generator. Every input below is ASSUMED, not measured.
export const SCENARIO_ASSUMPTIONS = {
  joinersPerTrip: '1 to 5 pledges, uniformly',
  direction: 'half outbound (hamlet to market side), half return (market side to hamlet)',
  weightKg: '60 to 300 kg per joiner load; anchor 400 to 700 kg',
  deadlines: 'anchor must reach the market by 09:00; half of outbound produce loads must be delivered by 10:00',
  reliability: 'each person is reliable (shows 95% of the time) or flaky (55%) with equal chance',
  history: 'each person has 2 to 9 past pledges in the ledger, outcomes drawn from their true rate',
  shows: 'on the day each joiner shows with their true rate, drawn once and shared by every policy',
};

const HAMLETS = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6'];
const MARKET = ['M', 'W', 'F'];

export function makeTrip(seed, { reliableShare = 0.5, pReliable = 0.95, pFlaky = 0.55, historyMin = 2, historyMax = 9 } = {}) {
  const rng = mulberry32(seed);
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const anchor = { id: 'A', personId: 'anchor', origin: 'V', dest: 'M', weightKg: 400 + rng() * 300, deadlineMin: 9 * 60 };
  const k = 1 + Math.floor(rng() * 5);
  const loads = []; const people = {};
  for (let i = 0; i < k; i++) {
    const out = rng() < 0.5;
    const h = pick(HAMLETS); const m = pick(MARKET);
    const pid = `P${i}`;
    const load = { id: `L${i}`, personId: pid, origin: out ? h : m, dest: out ? m : h, weightKg: 60 + rng() * 240 };
    if (out && rng() < 0.5) load.deadlineMin = 10 * 60;
    loads.push(load);
    const pTrue = rng() < reliableShare ? pReliable : pFlaky;
    const pledged = historyMin + Math.floor(rng() * (historyMax - historyMin + 1));
    let shown = 0;
    for (let j = 0; j < pledged; j++) if (rng() < pTrue) shown++;
    people[pid] = { pTrue, pledged, shown, showsToday: rng() < pTrue };
  }
  return { seed, anchor, loads, people };
}
