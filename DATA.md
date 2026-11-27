# Data

| Data | Source | Label |
|---|---|---|
| Corridor (10 places, coordinates in km) | Written by the team for the demo (`engine/corridor.js`). Not a real place. | SYNTHETIC |
| Road distance | Straight-line distance x 1.3 circuity | ASSUMED |
| Speed 25 km/h, 10 min per stop, day 06:00 to 18:00, capacity 1,000 kg | Team choice | ASSUMED |
| Rate card: ₹250 base + ₹16 per km, ₹40 per extra stop; a load's solo fare scales from 60% to 100% of a hire with its weight | Team choice, editable in the app | ASSUMED |
| People, names and show-up records in the console | Written by the team (`app/main.js`) | SYNTHETIC |
| Trips, pledges, reliabilities (95% or 55%) and records in the harness | Generated from fixed seeds (`harness/scenarios.js`) | SYNTHETIC |

No personal data is collected or stored. The console keeps its demo state in the browser's local storage on the device only.
