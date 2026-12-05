import { DEFAULT_CORRIDOR, distanceMatrix, placeIndex } from './corridor.js';
import { solveRoute } from './route.js';

// Labels: CITED-APPROX = taken from a public price page, approximately; ASSUMED = our choice, change it.
export const DEFAULT_SETTINGS = Object.freeze({
  vehicle: { capacityKg: 1000, speedKmh: 25, serviceMin: 10, startMin: 6 * 60, endMin: 18 * 60 }, // ASSUMED (Porter's Tata Ace page says 750 kg; see RESULTS_GUARANTEE.md)
  // Rate card. A hire is base + perKm x round-trip km. A load's solo fare is that hire scaled by
  // its weight: minShareOfHire + (1 - minShareOfHire) x weight / capacity.
  // baseRs: CITED-APPROX (Porter lists Tata Ace Bangalore from Rs 230, 1 km and 70 min included).
  // perKmRs: ASSUMED, inside the Rs 12.4 to 24.7 per km bracket from a two-point fit to Porter's outstation examples.
  // stopFeeRs, minShareOfHire: ASSUMED. The stop fee is the most sensitive input (RESULTS_GUARANTEE.md).
  rate: { baseRs: 230, perKmRs: 16, stopFeeRs: 40, minShareOfHire: 0.6 },
  // The guarantee dial. The quote is the (1 - epsilon) quantile of the pool ratio over show-up patterns, so
  // epsilon is the share of trips where the reserve is allowed to top a promise up. Everybody who shows
  // pays at most their quote at any epsilon; epsilon only moves what the reserve costs. ASSUMED operator choice.
  epsilon: 0.25,
  prior: { a: 1, b: 1 }, // Beta prior for show-up belief; a newcomer starts at 0.5
  // Show-up pledge: refundable, sized kappa x (1 - belief) x solo fare. kappa = 0 switches it off. ASSUMED.
  token: { kappa: 0.25 },
});

/**
 * Build a planning context for one tempo day.
 * @param {{corridor?:object, settings?:object, anchor:{id:string, personId?:string, origin:string, dest:string, weightKg:number, deadlineMin?:number}}} opts
 */
export function makeContext({ corridor = DEFAULT_CORRIDOR, settings = {}, anchor }) {
  const s = {
    vehicle: { ...DEFAULT_SETTINGS.vehicle, ...(settings.vehicle || {}) },
    rate: { ...DEFAULT_SETTINGS.rate, ...(settings.rate || {}) },
    epsilon: settings.epsilon ?? DEFAULT_SETTINGS.epsilon,
    prior: { ...DEFAULT_SETTINGS.prior, ...(settings.prior || {}) },
    token: { ...DEFAULT_SETTINGS.token, ...(settings.token || {}) },
  };
  if (anchor.origin !== corridor.depot) throw new Error('The anchor trip must start at the tempo home (depot)');
  const ctx = {
    corridor,
    pidx: placeIndex(corridor),
    dist: distanceMatrix(corridor),
    vehicle: s.vehicle,
    rate: s.rate,
    epsilon: s.epsilon,
    prior: s.prior,
    token: s.token,
    anchor: { ...anchor },
    cache: new Map(),
  };
  return ctx;
}

export function km(ctx, a, b) {
  return ctx.dist[ctx.pidx.get(a)][ctx.pidx.get(b)];
}

/** Plan for anchor + these joiner loads, memoised by load ids. Returns null if infeasible. */
export function plan(ctx, loads) {
  const key = loads.map((l) => l.id).sort().join('|');
  if (ctx.cache.has(key)) return ctx.cache.get(key);
  const r = solveRoute(ctx, loads);
  ctx.cache.set(key, r);
  return r;
}

/** Driver payout for a planned day: base + per-km x km + stop fee for every stop beyond the anchor drop. */
export function payout(ctx, route, joinerCount) {
  const { baseRs, perKmRs, stopFeeRs } = ctx.rate;
  return baseRs + perKmRs * route.km + stopFeeRs * 2 * joinerCount;
}

/**
 * Solo fare from the system rate card: what this load would pay to hire the tempo alone
 * (depot -> origin -> destination -> depot), scaled by weight. Any fare the customer
 * declares is ignored on purpose (adversary-proof).
 */
export function soloFare(ctx, load) {
  const d = ctx.corridor.depot;
  const roundKm = km(ctx, d, load.origin) + km(ctx, load.origin, load.dest) + km(ctx, load.dest, d);
  const { baseRs, perKmRs, minShareOfHire } = ctx.rate;
  const share = minShareOfHire + (1 - minShareOfHire) * Math.min(1, load.weightKg / ctx.vehicle.capacityKg);
  return (baseRs + perKmRs * roundKm) * share;
}

/** The anchor hired the whole tempo, so its solo fare is the anchor-only day payout. */
export function anchorFare(ctx) {
  const r = plan(ctx, []);
  if (!r) throw new Error('The anchor trip itself is not feasible with these settings');
  return payout(ctx, r, 0);
}
