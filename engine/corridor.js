// SYNTHETIC demo corridor. These are not real places. Coordinates are in km on a flat plane.
// Road distance = straight-line distance x circuity (ASSUMED).
export const DEFAULT_CORRIDOR = {
  label: 'Synthetic demo corridor (not a real place)',
  circuity: 1.3,
  depot: 'V',
  market: 'M',
  places: [
    { id: 'V', name: 'Village V (tempo home)', x: 0, y: 0, side: 'village' },
    { id: 'H1', name: 'Hamlet H1', x: 4, y: 3, side: 'village' },
    { id: 'H2', name: 'Hamlet H2', x: 7, y: -3, side: 'village' },
    { id: 'H3', name: 'Hamlet H3', x: 11, y: 2, side: 'village' },
    { id: 'H4', name: 'Hamlet H4', x: 14, y: -4, side: 'village' },
    { id: 'H5', name: 'Hamlet H5', x: 3, y: -6, side: 'village' },
    { id: 'H6', name: 'Hamlet H6', x: 16, y: 5, side: 'village' },
    { id: 'M', name: 'Market yard M', x: 22, y: 1, side: 'market' },
    { id: 'W', name: 'Wholesale lane W', x: 23, y: -2, side: 'market' },
    { id: 'F', name: 'Farm-input shop F', x: 20, y: 4, side: 'market' },
  ],
};

export function placeIndex(corridor) {
  const idx = new Map();
  corridor.places.forEach((p, i) => idx.set(p.id, i));
  return idx;
}

export function distanceMatrix(corridor) {
  const n = corridor.places.length;
  if (corridor.roadKm) {
    // Real road distances. Take the shortest path through the listed places (Floyd-Warshall) so the
    // matrix obeys the triangle inequality: skipping a stop can then never make a route longer.
    const d = corridor.roadKm.map((row) => Float64Array.from(row));
    for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (d[i][k] + d[k][j] < d[i][j]) d[i][j] = d[i][k] + d[k][j];
    }
    return d;
  }
  const d = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const a = corridor.places[i];
      const b = corridor.places[j];
      d[i][j] = Math.hypot(a.x - b.x, a.y - b.y) * corridor.circuity;
    }
  }
  return d;
}
