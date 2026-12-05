import { plan, payout, soloFare, anchorFare } from './model.js';

// Fare rules.
//
// Shared pool: the anchor and every "shared" joiner pay solo x Q, where Q is the pool's quoted ratio.
// Sequential rule (reused from published cost-sharing work, see CITATIONS.md): a newcomer is admitted
// only if no earlier quote rises. If joining the pool would raise Q, the newcomer may instead pay a
// flat add-on equal to the extra driver payout it causes (never more than its own solo fare), again
// only if Q does not rise. Otherwise it is told "not on this trip".
//
// Quote (ours): Q is the (1 - epsilon) quantile of the realised pool ratio over every pattern of who
// shows up, weighted by each person's own show-up belief. On the day, if the realised ratio is above
// Q, a reserve pays the difference, so nobody pays above their quote.
//
// Show-up pledge (ours): each joiner posts a refundable pledge of kappa x (1 - belief) x solo fare.
// It is returned if they show up and kept by the reserve if they do not. Reliable people post little;
// the pledge is how a good record replaces cash. The anchor hired the whole tempo and posts none.

const TOL = 1e-9;

/** Refundable show-up pledge for one joiner: kappa x (1 - belief) x solo fare. */
export function tokenFor(ctx, solo, beliefValue) {
  const b = Math.min(1, Math.max(0, beliefValue));
  return (ctx.token?.kappa ?? 0) * (1 - b) * solo;
}

function joiners(state) {
  return state.members.filter((m) => m.kind !== 'anchor');
}

export function startTrip(ctx) {
  const solo = anchorFare(ctx);
  return {
    Q: 1,
    members: [{ id: ctx.anchor.id, kind: 'anchor', load: ctx.anchor, solo, quote: solo, flatRs: null }],
    log: [],
  };
}

/** Realised pool ratio for one show-up pattern. */
function ratioFor(ctx, anchorSolo, shared, flats, shownMask) {
  const loads = [];
  let S = anchorSolo;
  let F = 0;
  shared.forEach((m, i) => { if (shownMask & (1 << i)) { loads.push(m.load); S += m.solo; } });
  flats.forEach((m, i) => { if (shownMask & (1 << (shared.length + i))) { loads.push(m.load); F += m.flatRs; } });
  const r = plan(ctx, loads);
  if (!r) return Infinity;
  return (payout(ctx, r, loads.length) - F) / S;
}

/**
 * The (1 - epsilon) quantile of the pool ratio over show-up patterns.
 * @param {(personId:string)=>number} belief show-up probability per person; 1 means "assume they show"
 */
export function quoteRatio(ctx, anchorSolo, shared, flats, belief, epsilon = ctx.epsilon) {
  const all = [...shared, ...flats];
  const n = all.length;
  const p = all.map((m) => Math.min(1, Math.max(0, belief(m.load.personId))));
  const pairs = [];
  for (let mask = 0; mask < 1 << n; mask++) {
    let w = 1;
    for (let i = 0; i < n; i++) w *= mask & (1 << i) ? p[i] : 1 - p[i];
    if (w <= 0) continue;
    pairs.push({ r: ratioFor(ctx, anchorSolo, shared, flats, mask), w });
  }
  pairs.sort((a, b) => a.r - b.r);
  const level = 1 - epsilon;
  let c = 0;
  for (const pr of pairs) {
    c += pr.w;
    if (c >= level - 1e-12) return pr.r;
  }
  return pairs[pairs.length - 1].r;
}

function withQuotes(state, Q) {
  return state.members.map((m) => (m.kind === 'flat' ? m : { ...m, quote: m.solo * Q }));
}

/**
 * Try to add a pledged load.
 * @param {object} policy {rule:'sequential'|'plain', belief:(personId)=>number}
 * @returns {{decision:'shared'|'flat'|'reject', reason:string, solo:number, quote:number|null, state:object, earlierRose:boolean}}
 * Any price-like field on the load (e.g. declaredFare, priceRs) is ignored by design.
 */
export function tryJoin(ctx, state, load, policy) {
  const solo = soloFare(ctx, load);
  const current = joiners(state).map((m) => m.load);
  if (current.some((l) => l.id === load.id)) throw new Error(`Load id ${load.id} is already on this trip`);
  const fullPlan = plan(ctx, [...current, load]);
  if (!fullPlan) {
    return { decision: 'reject', reason: 'Does not fit: capacity, a deadline or the day length would break', solo, quote: null, state, earlierRose: false };
  }
  const anchorSolo = state.members[0].solo;
  const member = { id: load.id, load, solo, token: tokenFor(ctx, solo, policy.belief(load.personId)) };

  if (policy.rule === 'plain') {
    // Marketplace-style re-split: everyone pays solo x D/S of the full group, assuming all show.
    const S = state.members.reduce((a, m) => a + m.solo, 0) + solo;
    const r = payout(ctx, fullPlan, current.length + 1) / S;
    if (r > 1 + TOL) return { decision: 'reject', reason: 'No saving for anyone', solo, quote: null, state, earlierRose: false };
    const earlierRose = state.members.some((m) => m.solo * r > m.quote + TOL);
    const members = [...state.members, { ...member, kind: 'shared', quote: solo * r, flatRs: null }].map((m) => ({ ...m, quote: m.solo * r }));
    const next = { Q: r, members, log: [...state.log, { loadId: load.id, decision: 'shared', Q: r }] };
    return { decision: 'shared', reason: 'Re-split for everyone', solo, quote: solo * r, state: next, earlierRose };
  }

  const shared = joiners(state).filter((m) => m.kind === 'shared');
  const flats = joiners(state).filter((m) => m.kind === 'flat');
  const Q0 = state.Q;

  const Q1 = quoteRatio(ctx, anchorSolo, [...shared, member], flats, policy.belief);
  if (Q1 <= Q0 + TOL) {
    const members = withQuotes({ members: [...state.members, { ...member, kind: 'shared', quote: solo * Q1, flatRs: null }] }, Q1);
    const next = { Q: Q1, members, log: [...state.log, { loadId: load.id, decision: 'shared', Q: Q1 }] };
    return { decision: 'shared', reason: 'Joins the shared pool; every earlier quote stays or falls', solo, quote: solo * Q1, state: next, earlierRose: false };
  }

  const basePlan = plan(ctx, current);
  const flatRs = payout(ctx, fullPlan, current.length + 1) - payout(ctx, basePlan, current.length);
  if (flatRs > solo + TOL) {
    return { decision: 'reject', reason: 'Hiring alone would be cheaper for this load', solo, quote: null, state, earlierRose: false };
  }
  const Q2 = quoteRatio(ctx, anchorSolo, shared, [...flats, { ...member, flatRs }], policy.belief);
  if (Q2 <= Q0 + TOL) {
    const members = withQuotes({ members: [...state.members, { ...member, kind: 'flat', quote: flatRs, flatRs }] }, Q2);
    const next = { Q: Q2, members, log: [...state.log, { loadId: load.id, decision: 'flat', Q: Q2 }] };
    return { decision: 'flat', reason: 'Pays only the extra cost it adds, so the pool quote does not rise', solo, quote: flatRs, state: next, earlierRose: false };
  }
  return { decision: 'reject', reason: 'Adding it would raise an earlier promise; offer the next trip', solo, quote: null, state, earlierRose: false };
}

/**
 * Settle the day once we know who showed up.
 * @param {Set<string>} shownIds ids of joiner loads that showed up (the anchor always travels)
 * @param {{reserve:boolean}} opts with reserve, nobody pays above their quote and the reserve tops up
 */
export function settle(ctx, state, shownIds, { reserve = true } = {}) {
  const js = joiners(state);
  const shownLoads = js.filter((m) => shownIds.has(m.id)).map((m) => m.load);
  const route = plan(ctx, shownLoads);
  const D = payout(ctx, route, shownLoads.length);
  const pool = state.members.filter((m) => m.kind !== 'flat' && (m.kind === 'anchor' || shownIds.has(m.id)));
  const flatsShown = js.filter((m) => m.kind === 'flat' && shownIds.has(m.id));
  const S = pool.reduce((a, m) => a + m.solo, 0);
  const F = flatsShown.reduce((a, m) => a + m.flatRs, 0);
  const r = (D - F) / S;
  const needsTopUp = r > state.Q + TOL;
  const rows = state.members.map((m) => {
    const shown = m.kind === 'anchor' || shownIds.has(m.id);
    const token = m.kind === 'anchor' ? 0 : m.token || 0;
    const pledge = { token, refund: shown ? token : 0, forfeit: shown ? 0 : token };
    if (!shown) return { id: m.id, kind: m.kind, shown, solo: m.solo, quote: m.quote, pays: 0, topUp: 0, ...pledge };
    if (m.kind === 'flat') return { id: m.id, kind: m.kind, shown, solo: m.solo, quote: m.quote, pays: m.flatRs, topUp: 0, ...pledge };
    const owed = m.solo * Math.max(0, r);
    const pays = reserve ? Math.min(owed, m.quote) : owed;
    return { id: m.id, kind: m.kind, shown, solo: m.solo, quote: m.quote, pays, topUp: owed - pays, ...pledge };
  });
  const paid = rows.reduce((a, x) => a + x.pays, 0);
  const forfeitRs = rows.reduce((a, x) => a + x.forfeit, 0);
  const topUpRs = Math.max(0, D - paid);
  return {
    route,
    D,
    r,
    Q: state.Q,
    needsTopUp,
    reserveRs: D - paid, // top-up paid by the reserve (0 if none; negative would mean a surplus)
    forfeitRs, // pledges kept by the reserve because those people did not show
    refundRs: rows.reduce((a, x) => a + x.refund, 0), // pledges handed back to people who showed
    reserveNetRs: forfeitRs - topUpRs, // what this trip adds to the reserve
    topUpNeededRs: rows.reduce((a, x) => a + Math.max(0, x.solo * Math.max(0, r) - x.quote) * (x.kind !== 'flat' && x.shown ? 1 : 0), 0),
    rows,
  };
}

export function sequentialPolicy(belief) {
  return { rule: 'sequential', belief };
}
export const PLAIN_POLICY = { rule: 'plain', belief: () => 1 };

/**
 * Expected fare for a member, given that member shows up, under the same beliefs used for the quote.
 * Shared members pay solo x min(r, Q); flat members pay their flat add-on.
 * This is a forecast (labelled as such in the app), not a promise. The promise is the quote.
 */
export function expectedFare(ctx, state, memberId, belief) {
  const m = state.members.find((x) => x.id === memberId);
  if (!m) throw new Error(`No member ${memberId}`);
  if (m.kind === 'flat') return m.flatRs;
  const js = joiners(state);
  const shared = js.filter((x) => x.kind === 'shared');
  const flats = js.filter((x) => x.kind === 'flat');
  const all = [...shared, ...flats];
  const p = all.map((x) => (x.id === memberId ? 1 : Math.min(1, Math.max(0, belief(x.load.personId)))));
  const anchorSolo = state.members[0].solo;
  let e = 0;
  for (let mask = 0; mask < 1 << all.length; mask++) {
    let w = 1;
    for (let i = 0; i < all.length; i++) w *= mask & (1 << i) ? p[i] : 1 - p[i];
    if (w <= 0) continue;
    e += w * Math.min(Math.max(0, ratioFor(ctx, anchorSolo, shared, flats, mask)), state.Q);
  }
  return m.solo * e;
}
