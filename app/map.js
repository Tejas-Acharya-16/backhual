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
    const big = p.id === corridor.depot || p.id === corridor.market;
    const on = highlight.has(p.id);
    return `<g class="place${big ? ' big' : ''}${on ? ' on' : ''}"><circle cx="${sx(p.x).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="${big ? 7 : 5}"/><text x="${sx(p.x).toFixed(1)}" y="${(sy(p.y) - 10).toFixed(1)}">${p.id}</text></g>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Corridor map with the planned route">
    <defs>
      <marker id="arrO" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="arrO"/></marker>
      <marker id="arrR" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="arrR"/></marker>
    </defs>${segs}${dots}</svg>`;
}

// Real basemap (OpenStreetMap tiles via Leaflet) when online. Resolves false if Leaflet cannot load,
// and the caller keeps the offline SVG map. Lines are straight between stops; distances are road km.
let leafletLoading = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve(true);
  if (!navigator.onLine) return Promise.resolve(false);
  if (leafletLoading) return leafletLoading;
  leafletLoading = new Promise((resolve) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(css);
    const js = document.createElement('script'); js.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    const t = setTimeout(() => resolve(false), 6000);
    js.onload = () => { clearTimeout(t); resolve(!!window.L); };
    js.onerror = () => { clearTimeout(t); resolve(false); };
    document.head.appendChild(js);
  });
  return leafletLoading;
}

export async function drawLeaflet(el, corridor, route, { highlight = new Set() } = {}) {
  if (!el || !corridor.places[0].lat) return false;
  const ok = await loadLeaflet();
  if (!ok) return false;
  const L = window.L;
  if (!el._map) {
    el._map = L.map(el, { zoomControl: true, attributionControl: true, scrollWheelZoom: false });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; OpenStreetMap contributors' }).addTo(el._map);
    el._layer = L.layerGroup().addTo(el._map);
    el._map.fitBounds(corridor.places.map((p) => [p.lat, p.lon]), { padding: [18, 18] });
  }
  const layer = el._layer; layer.clearLayers();
  const byId = new Map(corridor.places.map((p) => [p.id, p]));
  if (route) {
    let after = false;
    for (let i = 1; i < route.stops.length; i++) {
      const a = byId.get(route.stops[i - 1].placeId); const b = byId.get(route.stops[i].placeId);
      if (a.id !== b.id) {
        const loaded = route.stops[i - 1].onboardKg > 0;
        L.polyline([[a.lat, a.lon], [b.lat, b.lon]], { color: after ? '#0b7a55' : '#17201b', weight: 4, opacity: loaded ? 0.9 : 0.5, dashArray: loaded ? null : '6 8' }).addTo(layer);
      }
      if (route.stops[i].kind === 'anchor-drop') after = true;
    }
  }
  const onRoute = new Set(route ? route.stops.map((s) => s.placeId) : []);
  for (const p of corridor.places) {
    const big = p.id === corridor.depot || p.id === corridor.market;
    const on = highlight.has(p.id);
    const m = L.circleMarker([p.lat, p.lon], { radius: big ? 8 : 5, color: on ? '#0b7a55' : '#17201b', weight: 2, fillColor: on ? '#0b7a55' : big ? '#14231c' : '#ffffff', fillOpacity: 1 }).addTo(layer);
    m.bindTooltip(p.name.replace(' (market)', ''), { permanent: big || onRoute.has(p.id) || on, direction: 'top', offset: [0, -6], className: 'tip' });
  }
  setTimeout(() => el._map.invalidateSize(), 50);
  return true;
}
