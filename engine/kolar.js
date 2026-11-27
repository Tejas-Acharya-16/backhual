// REAL places and REAL road distances (not a real demand dataset).
// Places: OpenStreetMap (Nominatim), (c) OpenStreetMap contributors, ODbL. Retrieved 27 Nov 2026.
// Road distances: OSRM demo server table service (driving profile) on OpenStreetMap data, retrieved 27 Nov 2026.
// The Kolar point is the OSM town-centre node; the APMC yard is in the town but its exact OSM location was not found.
// Matrix is in metres, row = from, column = to (one-way streets make it slightly asymmetric).
export const KOLAR_SOURCE = 'Places: OpenStreetMap contributors (ODbL) via Nominatim. Road km: OSRM table service on OpenStreetMap data. Retrieved 27 Nov 2026.';

const PLACES = [
  ['K', 'Kolar town (market)', 13.1367201, 78.1337246, 'node/245618507', 'market'],
  ['BEL', 'Bellur', 13.1373251, 77.9918549, 'node/673919778', 'village'],
  ['NAR', 'Narasapura', 13.1382537, 78.0043951, 'node/245618402', 'village'],
  ['CHO', 'Chowdadenahalli', 13.1562937, 78.0104769, 'node/2574625446', 'village'],
  ['KHA', 'Khajikallahalli', 13.1226972, 78.005243, 'node/2575718030', 'village'],
  ['DOD', 'Dodda Ayyuru', 13.1068194, 78.0165224, 'node/3822438139', 'village'],
  ['ALA', 'Alahalli', 13.0903878, 78.0025393, 'node/2575713356', 'village'],
  ['CHU', 'Chunchadenahalli', 13.1167851, 78.0586945, 'node/3822438136', 'village'],
  ['PEM', 'Pemmashettihalli', 13.1513259, 78.0494542, 'node/3822452874', 'village'],
  ['HOG', 'Hogari Gollahalli', 13.1583357, 78.0909699, 'node/3822438144', 'village'],
  ['HGR', 'Hogari', 13.1572609, 78.1025903, 'node/3822351439', 'village'],
  ['SIP', 'Sipura', 13.1717109, 78.0970747, 'node/2950377433', 'village'],
  ['NER', 'Nernahalli', 13.0692261, 78.0804992, 'node/5228761517', 'village'],
];

const METRES = [
  [0, 16403, 14958, 17438, 15936, 15281, 17868, 9490, 12212, 6913, 5282, 7049, 10597],
  [16320, 0, 1608, 3680, 3995, 6647, 7931, 8499, 7913, 17091, 17871, 17943, 24014],
  [14872, 1608, 0, 2643, 2547, 5199, 9303, 7052, 6876, 16054, 19291, 16906, 22566],
  [17355, 3680, 2643, 0, 5030, 7682, 11304, 9534, 4748, 13926, 14706, 14778, 25049],
  [21060, 5536, 6838, 8910, 0, 2800, 5365, 13240, 13143, 22145, 25479, 22997, 12550],
  [16981, 8652, 7207, 9687, 2800, 0, 2762, 9161, 11645, 18066, 21400, 18918, 9888],
  [19569, 9088, 10390, 12462, 5365, 2762, 0, 11748, 14233, 20653, 23987, 21505, 11278],
  [9439, 8503, 7058, 9538, 8036, 7381, 9968, 0, 4275, 10696, 13858, 11548, 10687],
  [12011, 7913, 6876, 4748, 9263, 9981, 12568, 4190, 0, 7684, 8464, 8536, 19705],
  [6923, 17093, 16056, 13928, 17066, 16411, 18998, 10620, 7693, 0, 2230, 2302, 17463],
  [5282, 17833, 19794, 14668, 20772, 20117, 22704, 14326, 8433, 2190, 0, 2325, 15823],
  [7049, 17936, 16899, 14771, 17909, 17254, 19841, 11463, 8536, 2293, 2356, 0, 17589],
  [10597, 23991, 22546, 25026, 12550, 9888, 11278, 10687, 19800, 17086, 15455, 17221, 0],
];

const lat0 = 13.13; const lon0 = 78.06;
export const KOLAR_CORRIDOR = {
  label: 'Kolar, Karnataka: real villages and real road distances (OpenStreetMap + OSRM); demand is synthetic',
  source: KOLAR_SOURCE,
  depot: 'ALA',
  market: 'K',
  places: PLACES.map(([id, name, lat, lon, osm, side]) => ({
    id, name, lat, lon, osm, side,
    x: (lon - lon0) * 111.32 * Math.cos((lat0 * Math.PI) / 180),
    y: (lat - lat0) * 110.57,
  })),
  roadKm: METRES.map((r) => r.map((m) => m / 1000)),
};
