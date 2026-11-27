// Draws the corridor and the planned route as an SVG. Outbound leg in ink, return leg in the accent colour.
export function drawMap(corridor, route, { highlight = new Set() } = {}) {
  const xs = corridor.places.map((p) => p.x); const ys = corridor.places.map((p) => p.y);
  const pad = 3.2;
  const minX = Math.min(...xs) - pad; const maxX = Math.max(...xs) + pad;
  const minY = Math.min(...ys) - pad; const maxY = Math.max(...ys) + pad;
  const W = 360; const H = Math.round(W * (maxY - minY) / (maxX - minX));
  const sx = (x) => ((x - minX) / (maxX - minX)) * W;
  const sy = (y) => H - ((y - minY) / (maxY - minY)) * H;
  const byId = new Map(corridor.places.map((p) => [p.id, p]));
  let segs = '';
  if (route) {
    let afterAnchor = false;
    for (let i = 1; i < route.stops.length; i++) {
      const a = byId.get(route.stops[i - 1].placeId); const b = byId.get(route.stops[i].placeId);
      if (a.id === b.id) { if (route.stops[i].kind === 'anchor-drop') afterAnchor = true; continue; }
      const loaded = route.stops[i - 1].onboardKg > 0;
      const cls = afterAnchor ? 'seg ret' : 'seg out';
      segs += `<line class="${cls}${loaded ? '' : ' empty'}" x1="${sx(a.x).toFixed(1)}" y1="${sy(a.y).toFixed(1)}" x2="${sx(b.x).toFixed(1)}" y2="${sy(b.y).toFixed(1)}" marker-end="url(#arr${afterAnchor ? 'R' : 'O'})"/>`;
      if (route.stops[i].kind === 'anchor-drop') afterAnchor = true;
    }
  }
  const dots = corridor.places.map((p) => {
    const big = p.id === corridor.depot || p.id === 'M';
    const on = highlight.has(p.id);
    return `<g class="place${big ? ' big' : ''}${on ? ' on' : ''}"><circle cx="${sx(p.x).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="${big ? 7 : 5}"/><text x="${sx(p.x).toFixed(1)}" y="${(sy(p.y) - 10).toFixed(1)}">${p.id}</text></g>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Corridor map with the planned route">
    <defs>
      <marker id="arrO" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="arrO"/></marker>
      <marker id="arrR" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="arrR"/></marker>
    </defs>${segs}${dots}</svg>`;
}
