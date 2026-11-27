import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeContext, plan } from '../engine/model.js';
import { solveRoute } from '../engine/route.js';
import { mulberry32 } from '../engine/rng.js';

const PLACES = ['V', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'M', 'W', 'F'];

// Brute force: try every ordering of stops that respects pickup-before-drop, capacity and deadlines.
function bruteForce(ctx, loads) {
  const nodes = [{ place: ctx.anchor.dest, delta: -ctx.anchor.weightKg, deadline: ctx.anchor.deadlineMin ?? Infinity, pre: -1 }];
  loads.forEach((L) => {
    nodes.push({ place: L.origin, delta: L.weightKg, deadline: Infinity, pre: -1 });
    nodes.push({ place: L.dest, delta: -L.weightKg, deadline: L.deadlineMin ?? Infinity, pre: nodes.length - 1 });
  });
  const speed = ctx.vehicle.speedKmh / 60;
  const d = (a, b) => ctx.dist[ctx.pidx.get(a)][ctx.pidx.get(b)];
  let best = Infinity;
  const used = new Array(nodes.length).fill(false);
  function rec(prev, km, onboard, count) {
    if (count === nodes.length) {
      const total = km + d(prev, 'V');
      const end = ctx.vehicle.startMin + total / speed + ctx.vehicle.serviceMin * nodes.length;
      if (end <= ctx.vehicle.endMin + 1e-9 && total < best) best = total;
      return;
    }
    for (let i = 0; i < nodes.length; i++) {
      if (used[i]) continue;
      const n = nodes[i];
      if (n.pre >= 0 && !used[n.pre]) continue;
      const ob = onboard + n.delta;
      if (ob > ctx.vehicle.capacityKg + 1e-9) continue;
      const k2 = km + d(prev, n.place);
      if (ctx.vehicle.startMin + k2 / speed + ctx.vehicle.serviceMin * count > n.deadline + 1e-9) continue;
      used[i] = true; rec(n.place, k2, ob, count + 1); used[i] = false;
    }
  }
  if (ctx.anchor.weightKg > ctx.vehicle.capacityKg) return Infinity;
  rec('V', 0, ctx.anchor.weightKg, 0);
  return best;
}

test('exact planner matches brute force on 300 random small instances', () => {
  const rng = mulberry32(7);
  let feasible = 0; let infeasible = 0;
  for (let t = 0; t < 300; t++) {
    const ctx = makeContext({
      anchor: { id: 'A', origin: 'V', dest: 'M', weightKg: 300 + rng() * 500, deadlineMin: rng() < 0.5 ? 540 : undefined },
      settings: { vehicle: { capacityKg: 700 + rng() * 500 } },
    });
    const n = 1 + Math.floor(rng() * 4);
    const loads = [];
    for (let i = 0; i < n; i++) {
      let o = PLACES[Math.floor(rng() * PLACES.length)];
      let dd = PLACES[Math.floor(rng() * PLACES.length)];
      if (o === dd) dd = o === 'M' ? 'H1' : 'M';
      loads.push({ id: `L${i}`, origin: o, dest: dd, weightKg: 50 + rng() * 400, deadlineMin: rng() < 0.3 ? 480 + rng() * 300 : undefined });
    }
    const got = solveRoute(ctx, loads);
    const want = bruteForce(ctx, loads);
    if (want === Infinity) { assert.equal(got, null); infeasible++; } else { assert.ok(got); assert.ok(Math.abs(got.km - want) < 1e-6, `trial ${t}: ${got.km} vs ${want}`); feasible++; }
  }
  assert.ok(feasible > 100 && infeasible > 5, `cover both cases (feasible ${feasible}, infeasible ${infeasible})`);
});

test('a load heavier than the tempo is infeasible', () => {
  const ctx = makeContext({ anchor: { id: 'A', origin: 'V', dest: 'M', weightKg: 600 } });
  assert.equal(solveRoute(ctx, [{ id: 'X', origin: 'H3', dest: 'M', weightKg: 1200 }]), null);
});

test('capacity forces the planner to drop the anchor before picking up a big load', () => {
  const ctx = makeContext({ anchor: { id: 'A', origin: 'V', dest: 'M', weightKg: 900 } });
  const r = solveRoute(ctx, [{ id: 'X', origin: 'V', dest: 'H3', weightKg: 200 }]);
  assert.ok(r);
  const kinds = r.stops.map((s) => s.kind);
  assert.ok(kinds.indexOf('anchor-drop') < kinds.indexOf('pickup'));
  for (const s of r.stops) assert.ok(s.onboardKg <= 1000 + 1e-9);
});

test('an impossible deadline is infeasible', () => {
  const ctx = makeContext({ anchor: { id: 'A', origin: 'V', dest: 'M', weightKg: 400, deadlineMin: 6 * 60 + 10 } });
  assert.equal(plan(ctx, []), null);
});

test('dropping a load never makes the remaining plan longer (needed for the reserve maths)', () => {
  const rng = mulberry32(11);
  for (let t = 0; t < 100; t++) {
    const ctx = makeContext({ anchor: { id: 'A', origin: 'V', dest: 'M', weightKg: 500 } });
    const loads = [0, 1, 2].map((i) => ({ id: `L${i}`, origin: ['H1', 'H3', 'W', 'F'][Math.floor(rng() * 4)], dest: ['M', 'H2', 'H4', 'H6'][Math.floor(rng() * 4)], weightKg: 80 + rng() * 150 }));
    const all = plan(ctx, loads);
    if (!all) continue;
    for (let i = 0; i < 3; i++) {
      const sub = plan(ctx, loads.filter((_, j) => j !== i));
      assert.ok(sub && sub.km <= all.km + 1e-9);
    }
  }
});

test('real Kolar road network: exact planner matches brute force on 150 random instances', async () => {
  const { KOLAR_CORRIDOR } = await import('../engine/kolar.js');
  const ids = KOLAR_CORRIDOR.places.map((p) => p.id);
  const rng = mulberry32(99);
  let feasible = 0;
  for (let t = 0; t < 150; t++) {
    const ctx = makeContext({ corridor: KOLAR_CORRIDOR, anchor: { id: 'A', origin: 'ALA', dest: 'K', weightKg: 300 + rng() * 500, deadlineMin: 540 } });
    const n = 1 + Math.floor(rng() * 4);
    const loads = [];
    for (let i = 0; i < n; i++) {
      const o = ids[Math.floor(rng() * ids.length)];
      let d = ids[Math.floor(rng() * ids.length)];
      if (o === d) d = o === 'K' ? 'NAR' : 'K';
      loads.push({ id: `L${i}`, origin: o, dest: d, weightKg: 50 + rng() * 300 });
    }
    // brute force with the same ctx distances
    const got = solveRoute(ctx, loads);
    const want = bruteForceKolar(ctx, loads);
    if (want === Infinity) assert.equal(got, null); else { assert.ok(got); assert.ok(Math.abs(got.km - want) < 1e-6); feasible++; }
  }
  assert.ok(feasible > 100);
});

test('real Kolar road distances obey the triangle inequality after closure', async () => {
  const { KOLAR_CORRIDOR } = await import('../engine/kolar.js');
  const ctx = makeContext({ corridor: KOLAR_CORRIDOR, anchor: { id: 'A', origin: 'ALA', dest: 'K', weightKg: 500 } });
  const n = ctx.dist.length;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) assert.ok(ctx.dist[i][j] <= ctx.dist[i][k] + ctx.dist[k][j] + 1e-9);
  assert.ok(Math.abs(ctx.dist[ctx.pidx.get('ALA')][ctx.pidx.get('K')] - 19.569) < 0.01, 'Alahalli to Kolar is 19.6 road km (OSRM)');
});

function bruteForceKolar(ctx, loads) {
  const depot = ctx.corridor.depot;
  const nodes = [{ place: ctx.anchor.dest, delta: -ctx.anchor.weightKg, deadline: ctx.anchor.deadlineMin ?? Infinity, pre: -1 }];
  loads.forEach((L) => { nodes.push({ place: L.origin, delta: L.weightKg, deadline: Infinity, pre: -1 }); nodes.push({ place: L.dest, delta: -L.weightKg, deadline: L.deadlineMin ?? Infinity, pre: nodes.length - 1 }); });
  const speed = ctx.vehicle.speedKmh / 60; const d = (a, b) => ctx.dist[ctx.pidx.get(a)][ctx.pidx.get(b)];
  if (ctx.anchor.weightKg > ctx.vehicle.capacityKg) return Infinity;
  let best = Infinity; const used = new Array(nodes.length).fill(false);
  (function rec(prev, km, onboard, count) {
    if (count === nodes.length) { const total = km + d(prev, depot); if (ctx.vehicle.startMin + total / speed + ctx.vehicle.serviceMin * nodes.length <= ctx.vehicle.endMin + 1e-9 && total < best) best = total; return; }
    for (let i = 0; i < nodes.length; i++) {
      if (used[i]) continue; const nd = nodes[i]; if (nd.pre >= 0 && !used[nd.pre]) continue;
      const ob = onboard + nd.delta; if (ob > ctx.vehicle.capacityKg + 1e-9) continue;
      const k2 = km + d(prev, nd.place); if (ctx.vehicle.startMin + k2 / speed + ctx.vehicle.serviceMin * count > nd.deadline + 1e-9) continue;
      used[i] = true; rec(nd.place, k2, ob, count + 1); used[i] = false;
    }
  })(depot, 0, ctx.anchor.weightKg, 0);
  return best;
}
