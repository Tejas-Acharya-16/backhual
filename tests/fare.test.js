import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeContext, soloFare } from '../engine/model.js';
import { startTrip, tryJoin, settle, sequentialPolicy, PLAIN_POLICY } from '../engine/fare.js';
import { mulberry32 } from '../engine/rng.js';

const OUT = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6'];
const MKT = ['M', 'W', 'F'];

function randomTrip(rng, n) {
  const ctx = makeContext({ anchor: { id: 'A', personId: 'anchor', origin: 'V', dest: 'M', weightKg: 400 + rng() * 300, deadlineMin: 540 } });
  const loads = []; const p = {};
  for (let i = 0; i < n; i++) {
    const out = rng() < 0.5;
    const a = OUT[Math.floor(rng() * OUT.length)]; const b = MKT[Math.floor(rng() * MKT.length)];
    loads.push({ id: `L${i}`, personId: `P${i}`, origin: out ? a : b, dest: out ? b : a, weightKg: 60 + rng() * 240 });
    p[`P${i}`] = rng() < 0.5 ? 0.95 : 0.55;
  }
  return { ctx, loads, p };
}

test('null test: if everyone is certain to show, our quote equals the plain sequential rule and no reserve is ever used', () => {
  const rng = mulberry32(21);
  for (let t = 0; t < 150; t++) {
    const { ctx, loads } = randomTrip(rng, 1 + Math.floor(rng() * 4));
    let ours = startTrip(ctx); let seq = startTrip(ctx);
    const sure = sequentialPolicy(() => 1);
    for (const L of loads) {
      const a = tryJoin(ctx, ours, L, sure); const b = tryJoin(ctx, seq, L, sure);
      assert.equal(a.decision, b.decision);
      ours = a.state; seq = b.state;
      assert.ok(Math.abs(ours.Q - seq.Q) < 1e-12);
    }
    const s = settle(ctx, ours, new Set(ours.members.map((m) => m.id)));
    assert.equal(s.needsTopUp, false);
    assert.ok(Math.abs(s.reserveRs) < 1e-6, `reserve ${s.reserveRs}`);
  }
});

test('sequential rule: no earlier quote ever rises when someone joins (500 random trips)', () => {
  const rng = mulberry32(31);
  for (let t = 0; t < 500; t++) {
    const { ctx, loads, p } = randomTrip(rng, 1 + Math.floor(rng() * 5));
    const pol = sequentialPolicy((pid) => p[pid] ?? 1);
    let st = startTrip(ctx);
    for (const L of loads) {
      const before = new Map(st.members.map((m) => [m.id, m.quote]));
      const r = tryJoin(ctx, st, L, pol);
      for (const m of r.state.members) if (before.has(m.id)) assert.ok(m.quote <= before.get(m.id) + 1e-9, `quote rose for ${m.id}`);
      st = r.state;
    }
  }
});

test('plain re-split does raise earlier quotes in some trips (so the comparison is real)', () => {
  const rng = mulberry32(31);
  let rose = 0;
  for (let t = 0; t < 300; t++) {
    const { ctx, loads } = randomTrip(rng, 2 + Math.floor(rng() * 4));
    let st = startTrip(ctx);
    for (const L of loads) { const r = tryJoin(ctx, st, L, PLAIN_POLICY); if (r.earlierRose) rose++; st = r.state; }
  }
  assert.ok(rose > 0);
});

test('with the reserve, nobody who shows pays above their quote, and the books balance (1,000 random days)', () => {
  const rng = mulberry32(41);
  for (let t = 0; t < 1000; t++) {
    const { ctx, loads, p } = randomTrip(rng, 1 + Math.floor(rng() * 5));
    const pol = sequentialPolicy((pid) => p[pid] ?? 1);
    let st = startTrip(ctx);
    for (const L of loads) st = tryJoin(ctx, st, L, pol).state;
    const shown = new Set(st.members.filter((m) => m.kind !== 'anchor' && rng() < p[m.load.personId]).map((m) => m.id));
    const s = settle(ctx, st, shown);
    for (const row of s.rows) if (row.shown) assert.ok(row.pays <= row.quote + 1e-6, `${row.id} pays ${row.pays} > ${row.quote}`);
    const paid = s.rows.reduce((a, x) => a + x.pays, 0);
    assert.ok(Math.abs(paid + s.reserveRs - s.D) < 1e-6, 'payments + reserve = driver payout');
    assert.ok(s.reserveRs >= -1e-6, 'reserve never needs to absorb a negative top-up here');
    for (const row of s.rows) if (row.kind !== 'flat' && row.shown) assert.ok(row.pays <= row.solo + 1e-6, 'nobody pays above solo');
  }
});

test('break test: a declared or inflated fare on the load is ignored', () => {
  const ctx = makeContext({ anchor: { id: 'A', origin: 'V', dest: 'M', weightKg: 500 } });
  const L = { id: 'L1', personId: 'p', origin: 'H3', dest: 'M', weightKg: 150 };
  const cheat = { ...L, declaredFare: 99999, soloFareRs: 99999, priceRs: 1, quote: 1 };
  assert.equal(soloFare(ctx, L), soloFare(ctx, cheat));
  const pol = sequentialPolicy(() => 0.9);
  const a = tryJoin(ctx, startTrip(ctx), L, pol); const b = tryJoin(ctx, startTrip(ctx), cheat, pol);
  assert.equal(a.quote, b.quote); assert.equal(a.state.Q, b.state.Q);
});

test('break test: the dispatcher cannot set a price; the same inputs always give the same quotes', () => {
  const rng = mulberry32(51);
  const { ctx, loads, p } = randomTrip(rng, 4);
  const pol = sequentialPolicy((pid) => p[pid]);
  const run = () => { let st = startTrip(ctx); for (const L of loads) st = tryJoin(ctx, st, { ...L, dispatcherNote: 'friend, give discount' }, pol).state; return st.members.map((m) => m.quote); };
  assert.deepEqual(run(), run());
});

test('reliability lever: the same loads get a bigger promised saving when people are more reliable', () => {
  const rng = mulberry32(61);
  let strictlyBetter = 0;
  for (let t = 0; t < 200; t++) {
    const { ctx, loads } = randomTrip(rng, 2 + Math.floor(rng() * 3));
    const run = (p) => { let st = startTrip(ctx); for (const L of loads) st = tryJoin(ctx, st, L, sequentialPolicy(() => p)).state; return st; };
    const hi = run(0.95); const lo = run(0.6);
    const ids = new Set(lo.members.map((m) => m.id));
    if (hi.members.every((m) => ids.has(m.id)) && hi.members.length === lo.members.length) {
      assert.ok(hi.Q <= lo.Q + 1e-12, 'higher show-up belief never gives a worse quote for the same pool');
      if (hi.Q < lo.Q - 1e-9) strictlyBetter++;
    }
  }
  assert.ok(strictlyBetter > 20);
});

test('ledger: belief follows the record and a day is recorded per pledge', async () => {
  const { belief, recordDay } = await import('../engine/ledger.js');
  assert.equal(belief(undefined), 0.5);
  assert.equal(belief({ pledged: 8, shown: 8 }), 0.9);
  const members = [{ kind: 'anchor', load: { id: 'A' } }, { kind: 'shared', id: 'x', load: { id: 'x', personId: 'p1' } }, { kind: 'flat', id: 'y', load: { id: 'y', personId: 'p2' } }];
  const next = recordDay({ p1: { pledged: 1, shown: 1 } }, members, new Set(['x']));
  assert.deepEqual(next, { p1: { pledged: 2, shown: 2 }, p2: { pledged: 1, shown: 0 } });
});

test('real Kolar roads: promises hold with the reserve, books balance, no earlier promise rises (800 random days)', async () => {
  const { KOLAR_CORRIDOR } = await import('../engine/kolar.js');
  const { makeTrip } = await import('../harness/scenarios.js');
  for (let seed = 5000; seed < 5800; seed++) {
    const trip = makeTrip(seed, {}, KOLAR_CORRIDOR);
    const ctx = makeContext({ corridor: KOLAR_CORRIDOR, anchor: trip.anchor });
    const pol = sequentialPolicy((pid) => trip.people[pid].pTrue);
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
});
