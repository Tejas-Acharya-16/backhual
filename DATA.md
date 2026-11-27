# Data

| Data | Source | Label |
|---|---|---|
| Kolar corridor: 13 real places with OSM ids and coordinates (`engine/kolar.js`) | OpenStreetMap contributors via Nominatim, ODbL, retrieved 27 Nov 2026 | REAL |
| Road distances between them (13 x 13, metres) | OSRM table service on OpenStreetMap data, retrieved 27 Nov 2026; shortest-path closure applied | REAL |
| Kolar point | OSM town-centre node; the APMC yard is in the town but its exact OSM location was not found | APPROXIMATE |
| Crate weight 15 kg | Press reports on Kolar APMC (CITATIONS.md) | CITED |
| Test-only corridor (`engine/corridor.js`, 10 places, straight-line x 1.3) | Written by the team; used only in some tests | SYNTHETIC |
| Speed 25 km/h, 10 min per stop, day 06:00 to 18:00, capacity 1,000 kg | Team choice | ASSUMED |
| Rate card: ₹250 base + ₹16 per km, ₹40 per extra stop; a load's solo fare scales from 60% to 100% of a hire with its weight | Team choice, editable in the app | ASSUMED |
| People, names and show-up records in the console | Written by the team (`app/main.js`) | SYNTHETIC |
| Trips, pledges, reliabilities (95% or 55%) and records in the harness | Generated from fixed seeds (`harness/scenarios.js`) | SYNTHETIC |

Map tiles shown in the app come from tile.openstreetmap.org (© OpenStreetMap contributors). No personal data is collected or stored. The console keeps its demo state in the browser's local storage on the device only.
