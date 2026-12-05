import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeContext } from '../engine/model.js';
import { startTrip, tryJoin, settle, sequentialPolicy, tokenFor, quoteRatio } from '../engine/fare.js';
import { belief } from '../engine/ledger.js';
import { KOLAR_CORRIDOR } from '../engine/kolar.js';
import { makeTrip } from '../harness/scenarios.js';

function runDay(seed, settings = {}, showAll = false) {
  const trip = makeTrip(seed, {}, KOLAR_CORRIDOR);
  const ctx = makeContext({ corridor: KOLAR_CORRIDOR, anchor: trip.anchor, settings });
  const pol = sequentialPolicy((pid) => belief(trip.people[pid]));
  let st = startTrip(ctx);
  for (const L of trip.loads) st = tryJoin(ctx, st, L, pol).state;
  const js = st.members.filter((m) => m.kind !== 'anchor');
  const shown = new Set(js.filter((m) => showAll || trip.people[m.load.personId].showsToday).map((m) => m.id));
  return { trip, ctx, st, js, shown, s: settle(ctx, st, shown, { reserve: true }) };
}

test('pledge size: reliable people post less, newcomers post kappa/2 of the fare, kappa 0 switches it off', () => {
  const ctx = makeContext({ anchor: { id: 'A', origin: 'V', dest: 'M', weightKg: 500 } });
  const k = ctx.token.kappa;
  assert.ok(k > 0);
  assert.equal(tokenFor(ctx, 400, 1), 0);
  assert.ok(Math.abs(tokenFor(ctx, 400, 0.5) - k * 0.5 * 400) < 1e-9);
  assert.ok(tokenFor(ctx, 400, 0.9) < tokenFor(ctx, 400, 0.6));
  const off = makeContext({ anchor: { id: 'A', origin: 'V', dest: 'M', weightKg: 500 }, settings: { token: { kappa: 0 } } });
  assert.equal(tokenFor(off, 400, 0.2), 0);
});

test('pledge books: every pledge is either refunded (showed) or forfeited (did not), never both, anchor posts none (800 Kolar days)', () => {
  for (let seed = 5000; seed < 5800; seed++) {
    const { s, st } = runDay(seed);
    let tokens = 0;
    s.rows.forEach((row, i) => {
      const m = st.members[i];
      if (m.kind === 'anchor') { assert.equal(row.token, 0); return; }
      assert.ok(Math.abs(row.refund + row.forfeit - row.token) < 1e-9);
      assert.ok(row.shown ? row.forfeit === 0 : row.refund === 0);
      tokens += row.token;
    });
    assert.ok(Math.abs(s.refundRs + s.forfeitRs - tokens) < 1e-6);
    assert.ok(Math.abs(s.reserveNetRs - (s.forfeitRs - Math.max(0, s.reserveRs))) < 1e-9);
  }
});

test('if everyone shows, every pledge comes back and nothing is forfeited', () => {
  for (let seed = 6000; seed < 6300; seed++) {
    const { s, js } = runDay(seed, {}, true);
    assert.equal(s.forfeitRs, 0);
    assert.ok(Math.abs(s.refundRs - js.reduce((a, m) => a + m.token, 0)) < 1e-9);
  }
});

test('the pledge never changes a price: same quotes with the pledge on or off', () => {
  for (let seed = 7000; seed < 7300; seed++) {
    const on = runDay(seed, { token: { kappa: 0.25 } }, true);
    const off = runDay(seed, { token: { kappa: 0 } }, true);
    assert.deepEqual(on.st.members.map((m) => m.quote), off.st.members.map((m) => m.quote));
    assert.deepEqual(on.s.rows.map((r) => r.pays), off.s.rows.map((r) => r.pays));
  }
});

test('break test: a declared pledge on the load is ignored, it is computed from the record and the solo fare', () => {
  const ctx = makeContext({ anchor: { id: 'A', origin: 'V', dest: 'M', weightKg: 500 } });
  const L = { id: 'L1', personId: 'p', origin: 'H3', dest: 'M', weightKg: 150 };
  const pol = sequentialPolicy(() => 0.6);
  const a = tryJoin(ctx, startTrip(ctx), L, pol).state.members[1];
  const b = tryJoin(ctx, startTrip(ctx), { ...L, token: 0, tokenRs: 0 }, pol).state.members[1];
  assert.equal(a.token, b.token);
  assert.ok(a.token > 0);
});

test('guarantee dial: a bolder epsilon never gives a higher quote for the same pool', () => {
  for (let seed = 8000; seed < 8200; seed++) {
    const { ctx, st, trip } = runDay(seed);
    const shared = st.members.filter((m) => m.kind === 'shared');
    const flats = st.members.filter((m) => m.kind === 'flat');
    if (!shared.length && !flats.length) continue;
    const b = (pid) => belief(trip.people[pid]);
    let prev = Infinity;
    for (const eps of [0.01, 0.05, 0.15, 0.25, 0.35, 0.5]) {
      const q = quoteRatio(ctx, st.members[0].solo, shared, flats, b, eps);
      assert.ok(q <= prev + 1e-12, `quote rose from ${prev} to ${q} at epsilon ${eps}`);
      prev = q;
    }
  }
});

test('at every epsilon: nobody who shows pays above their quote, no earlier quote rises, books balance (600 days each)', () => {
  for (const eps of [0.05, 0.25, 0.5]) {
    for (let seed = 9000; seed < 9600; seed++) {
      const trip = makeTrip(seed, {}, KOLAR_CORRIDOR);
      const ctx = makeContext({ corridor: KOLAR_CORRIDOR, anchor: trip.anchor, settings: { epsilon: eps } });
      const pol = sequentialPolicy((pid) => belief(trip.people[pid]));
      let st = startTrip(ctx);
      for (const L of trip.loads) {
        const before = new Map(st.members.map((m) => [m.id, m.quote]));
        st = tryJoin(ctx, st, L, pol).state;
        for (const m of st.members) if (before.has(m.id)) assert.ok(m.quote <= before.get(m.id) + 1e-9);
      }
      const shown = new Set(st.members.filter((m) => m.kind !== 'anchor' && trip.people[m.load.personId].showsToday).map((m) => m.id));
      const s = settle(ctx, st, shown);
      for (const row of s.rows) if (row.shown) assert.ok(row.pays <= row.quote + 1e-6);
      assert.ok(Math.abs(s.rows.reduce((a, x) => a + x.pays, 0) + s.reserveRs - s.D) < 1e-6);
    }
  }
});

// A measured property of the synthetic days, not a theorem: the all-show pattern has the lowest
// pool ratio here, so the reserve is only ever called on a day when somebody did not show up.
test('measured: in 1,500 synthetic days at epsilon 5%, 25% and 35%, every top-up day also had a no-show', () => {
  for (const eps of [0.05, 0.25, 0.35]) {
    for (let seed = 1000; seed < 1500; seed++) {
      const { s, js, shown } = runDay(seed, { epsilon: eps });
      if (s.reserveRs > 1e-6) assert.ok(shown.size < js.length, `seed ${seed} eps ${eps}: top-up with nobody missing`);
    }
  }
});
