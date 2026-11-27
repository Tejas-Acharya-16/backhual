// Exact single-vehicle pickup-and-delivery planner for one tempo day.
// The tempo starts at the depot carrying the anchor load, must deliver the anchor at its
// destination by its deadline, may pick up and drop joiner loads on either leg, and must be
// back at the depot by the end of the day. Capacity is checked at every stop.
// Exact dynamic programme over (visited set, last stop): minimum km, which is also minimum time
// because speed and service time are fixed and windows are deadlines only.
// Practical limit: about 7 joiner loads (15 stops) on a phone.

export const MAX_JOINERS = 7;

function popcount(x) {
  let c = 0;
  while (x) { x &= x - 1; c++; }
  return c;
}

/**
 * @param {object} ctx  from makeContext
 * @param {Array<{id:string, origin:string, dest:string, weightKg:number, deadlineMin?:number}>} loads joiner loads
 * @returns {null | {km:number, stops:Array, endMin:number, utilisation:number, returnLoadedShare:number, outboundKm:number, returnKm:number}}
 */
export function solveRoute(ctx, loads) {
  if (loads.length > MAX_JOINERS) throw new Error(`At most ${MAX_JOINERS} joiner loads per trip`);
  const { dist, pidx, vehicle, anchor } = ctx;
  const depot = pidx.get(ctx.corridor.depot);
  const Q = vehicle.capacityKg;
  const speed = vehicle.speedKmh / 60; // km per minute
  const svc = vehicle.serviceMin;

  // Node 0: anchor delivery. Node 1+2i: pickup of load i. Node 2+2i: delivery of load i.
  const place = [pidx.get(anchor.dest)];
  const delta = [-anchor.weightKg];
  const deadline = [anchor.deadlineMin ?? Infinity];
  const prereq = [0];
  const meta = [{ kind: 'anchor-drop', loadId: anchor.id }];
  for (let i = 0; i < loads.length; i++) {
    const L = loads[i];
    if (!pidx.has(L.origin) || !pidx.has(L.dest)) throw new Error(`Unknown place in load ${L.id}`);
    if (L.origin === L.dest) throw new Error(`Load ${L.id} has the same origin and destination`);
    if (!(L.weightKg > 0)) throw new Error(`Load ${L.id} needs a positive weight`);
    place.push(pidx.get(L.origin)); delta.push(L.weightKg); deadline.push(Infinity); prereq.push(0);
    meta.push({ kind: 'pickup', loadId: L.id });
    place.push(pidx.get(L.dest)); delta.push(-L.weightKg); deadline.push(L.deadlineMin ?? Infinity);
    prereq.push(1 << (1 + 2 * i));
    meta.push({ kind: 'drop', loadId: L.id });
  }
  if (anchor.weightKg > Q) return null;
  const m = place.length;
  const full = (1 << m) - 1;
  const size = 1 << m;

  const loadOf = new Float64Array(size);
  loadOf[0] = anchor.weightKg;
  for (let mask = 1; mask < size; mask++) {
    const low = mask & -mask;
    const j = 31 - Math.clz32(low);
    loadOf[mask] = loadOf[mask ^ low] + delta[j];
  }

  const dp = new Float64Array(size * m).fill(Infinity);
  const parent = new Int8Array(size * m).fill(-1);
  const t0 = vehicle.startMin;

  for (let j = 0; j < m; j++) {
    if (prereq[j] !== 0) continue;
    const bit = 1 << j;
    if (loadOf[bit] > Q + 1e-9) continue;
    const km = dist[depot][place[j]];
    if (t0 + km / speed > deadline[j] + 1e-9) continue;
    dp[bit * m + j] = km;
  }

  for (let mask = 1; mask < size; mask++) {
    const served = popcount(mask);
    for (let j = 0; j < m; j++) {
      const cur = dp[mask * m + j];
      if (cur === Infinity) continue;
      for (let k = 0; k < m; k++) {
        const kb = 1 << k;
        if (mask & kb) continue;
        if ((prereq[k] & mask) !== prereq[k]) continue;
        const nm = mask | kb;
        if (loadOf[nm] > Q + 1e-9) continue;
        const km = cur + dist[place[j]][place[k]];
        const arrive = t0 + km / speed + svc * served;
        if (arrive > deadline[k] + 1e-9) continue;
        const idx = nm * m + k;
        if (km < dp[idx] - 1e-12) { dp[idx] = km; parent[idx] = j; }
      }
    }
  }

  let best = Infinity; let last = -1;
  for (let j = 0; j < m; j++) {
    const cur = dp[full * m + j];
    if (cur === Infinity) continue;
    const km = cur + dist[place[j]][depot];
    const end = t0 + km / speed + svc * m;
    if (end > vehicle.endMin + 1e-9) continue;
    if (km < best - 1e-12) { best = km; last = j; }
  }
  if (last < 0) return null;

  const order = [];
  let mask = full; let j = last;
  while (j >= 0) {
    order.push(j);
    const pj = parent[mask * m + j];
    mask ^= 1 << j;
    j = pj;
  }
  order.reverse();

  // Walk the route to report times, load on board, utilisation and the return-leg fill.
  const stops = [];
  let prev = depot; let km = 0; let onboard = anchor.weightKg; let kgKm = 0;
  let seenAnchor = false; let outboundKm = 0; let returnKm = 0; let returnLoadedKm = 0;
  stops.push({ placeId: ctx.corridor.places[depot].id, kind: 'start', loadId: anchor.id, arriveMin: t0, onboardKg: onboard });
  order.forEach((node, i) => {
    const seg = dist[prev][place[node]];
    kgKm += onboard * seg;
    if (seenAnchor) { returnKm += seg; if (onboard > 0) returnLoadedKm += seg; } else { outboundKm += seg; }
    km += seg;
    onboard += delta[node];
    if (node === 0) seenAnchor = true;
    stops.push({ placeId: ctx.corridor.places[place[node]].id, kind: meta[node].kind, loadId: meta[node].loadId, arriveMin: t0 + km / speed + svc * i, onboardKg: onboard });
    prev = place[node];
  });
  const back = dist[prev][depot];
  kgKm += onboard * back;
  returnKm += back; if (onboard > 0) returnLoadedKm += back;
  km += back;
  const endMin = t0 + km / speed + svc * m;
  stops.push({ placeId: ctx.corridor.places[depot].id, kind: 'end', loadId: null, arriveMin: endMin, onboardKg: onboard });

  return {
    km,
    stops,
    endMin,
    outboundKm,
    returnKm,
    utilisation: km > 0 ? kgKm / (Q * km) : 0,
    returnLoadedShare: returnKm > 0 ? returnLoadedKm / returnKm : 0,
  };
}
