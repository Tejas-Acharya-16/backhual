# Backhaul

**Fill a tempo's empty return trip with a written price ceiling that nobody who shows up ever pays above, even when a neighbour does not show up.**

Tech4Bharat · GAVS 2026 · Theme: Rural FMCG and logistics · Problem 5.3: *Rural freight moves half-empty, late and at high cost.*
Team **late smashers**: Tejas, Devansh Awasthi, Satyajeet.

- **Live app (dispatcher console):** https://tejas-acharya-16.github.io/backhual/
- **Proof page (same trips, same no-shows, different rules):** https://tejas-acharya-16.github.io/backhual/proof.html

> **Real places, synthetic demand.** The map uses 13 real villages and towns around Kolar, Karnataka, with real road distances (OpenStreetMap + OSRM). The people, their loads and the reliability mix are made up for the demo. The rate card is calibrated to the nearest published figure we found (see Limits) and is still **ASSUMED**. No real money moves. Results are **SIMULATED**. We have not yet measured anything with real users.

---

## The problem, in one moment

Kolar's APMC is described in the press as Asia's second-largest tomato market, with around 1,500 vehicles entering and leaving it daily in season (see CITATIONS.md). A small tempo has been hired to carry one farmer's tomato crates from Alahalli to Kolar. It comes back empty. In the next hamlet, a shop owner needs a few sacks of stock brought back, and a neighbour has 150 kg for the same market. Nobody can safely promise them a lower fare: if one of them does not turn up, the shared cost rises and the promise breaks. So nobody promises, and the tempo returns empty.

## The honest position

Matching return loads to empty trucks is a crowded idea (freight apps, government load-posting portals, and several hackathon entries do some version of it). We do not claim it as ours. What we built and tested is the part those tools skip: **a price ceiling that is printed at pledge time, can only fall, and is never exceeded by anyone who shows up**, with the money mechanics of what happens when someone does not.

## How it works

```mermaid
flowchart LR
  A[Anchor trip<br/>already hired] --> B[Roll call<br/>dispatcher takes pledges<br/>speech in, tap to confirm]
  B --> C[Exact planner<br/>both legs, capacity,<br/>deadlines]
  C --> D[Join rule<br/>no earlier ceiling may rise]
  D --> E[Ceiling<br/>from show-up record<br/>and the guarantee dial]
  E --> P[Show-up pledge<br/>small, refundable,<br/>sized by record]
  P --> F[Trip day<br/>who showed?]
  F --> G[Settle<br/>pledges returned or kept,<br/>reserve pays any gap]
  G --> H[Spoken receipt<br/>+ record updated]
  H -. better record, bigger ceiling, smaller pledge .-> E
```

1. **Anchor.** Someone has already hired the tempo from the village (Alahalli) to the market town (Kolar).
2. **Roll call.** A village dispatcher (a local micro-entrepreneur) takes pledges by phone: who, from where, to where, how many crates (15 kg each) or kg. The amount can be spoken; the number is shown back and only used after the dispatcher taps *Check price*. A load that cannot join today goes on a **next-trip waitlist**.
3. **Plan.** An exact pickup-and-delivery planner (dynamic programme over stop sets, verified against brute force) plans both legs on **real road distances** with capacity, the anchor's market deadline and any delivery deadlines.
4. **Join rule (reused).** Each load's *solo fare* comes from a system rate card, never from what anyone declares. The anchor and joiners share the driver's payout in proportion to solo fares. A newcomer is admitted only if **no earlier ceiling rises**; otherwise it may pay a flat add-on equal to the extra cost it causes, or is offered the next trip.
5. **Ceiling and the guarantee dial (ours).** Each person's ceiling is the (1 − ε) quantile of the shared rate over every pattern of who might not show up, weighted by **each person's own show-up record**. The dispatcher picks ε: Cautious 5%, Balanced 15%, Bold 25% (default), Boldest 35%. Whoever shows pays at most their ceiling at every ε; the dial only changes how high the printed ceiling is and what the reserve costs.
6. **Show-up pledge (ours).** Each joiner leaves a small refundable pledge = κ × (1 − their belief) × solo fare (κ = 0.25 by default). It is handed back if they show and kept by the reserve if they do not. Reliable people leave almost nothing: reliability replaces cash. A pledge never changes anyone's price (tested).
7. **Settle.** On the day, if the real shared rate comes out above a ceiling, the **reserve** pays the gap, so nobody pays above their ceiling. Pledges are returned or forfeited.
8. **Receipt.** Fares are read aloud (English, Hindi, Kannada) with the numbers that produced them, can be sent by **SMS or WhatsApp**, and the show-up record is updated.

The model never sets a price. Speech recognition and read-aloud use the phone browser's built-in speech services; the planner and the rules decide every number. The whole engine runs on the phone and the app installs as an offline web app, so it keeps working with no signal once loaded. When online, it shows a real OpenStreetMap basemap.

In the app: a **guided story** (four pledges in the evening, two no-shows in the morning, the settlement, and what an "assume everyone shows" rule would have charged), a **price board** for tomorrow's tempo that the dispatcher can send on WhatsApp, and the **proof page** with all the tables below.

## What is reused and what is ours

| Reused (cited in [CITATIONS.md](CITATIONS.md)) | Ours |
|---|---|
| "An earlier customer's cost never rises when someone joins" (sequential individual rationality; proportional online cost sharing) | A ceiling that also survives **no-shows**: quantile over show-up patterns + reserve |
| Shared fares guaranteed up front (ride-hailing) | Ceiling computed from **each person's show-up record**, for a thin rural market, with a **dial** that trades a bolder printed ceiling for reserve cost |
| Village-entrepreneur aggregation (agriculture programmes) | A **record-sized refundable pledge** so that reliable people carry almost no cost and flaky ones fund the reserve |
| Pickup-and-delivery routing (operations research) | Exact planner for **both legs** of one tempo day, on a phone |
| | Voice-first roll call and spoken receipts for people who do not read |
| | A **replay harness** that compares rules on identical trips and no-shows |

We do **not** claim a new mechanism. Deposits, reputation-based pricing and quantile guarantees each have precedents elsewhere. We claim a tested combination for a setting the cited work does not address.

## Results (SIMULATED)

2,000 trips on the **real Kolar road network** with synthetic pledges; every rule sees the same pledges in the same order and the same no-shows. Full tables, sensitivity runs and assumptions: [RESULTS.md](RESULTS.md) and [RESULTS_GUARANTEE.md](RESULTS_GUARANTEE.md). Regenerate with `npm run harness`.

"Ceiling heard when joining" is what a joiner is told at the moment they pledge (against their solo fare). "Final ceiling" is what everyone's ceiling has fallen to after the last pledge, anchor included. "Saving actually paid" is against solo fare, for people who showed.

| Rule | Ceiling heard when joining | Final ceiling | Saving actually paid | Trips where the ceiling needs a top-up | Top-up cost (% of driver payout) | Trips where an earlier fare rose at a join |
|---|---|---|---|---|---|---|
| Plain re-split, assumes everyone shows | 40.5% | 47.4% | 40.7% | 53.1% (broken, no reserve) | 9.6% | 12.7% |
| Sequential rule, assumes everyone shows | 40.2% | 47.4% | 40.7% | 53.0% (broken, no reserve) | 9.7% | 0% |
| Sequential + one pooled show-up rate + reserve | 18.6% | 30.8% | 41.7% | 8.8% | 1.2% | 0% |
| **Backhaul** (personal record + reserve, ε 25%) | **25.8%** | **34.5%** | **41.9%** | **9.7%** | **1.4%** | **0%** |
| Oracle: true show-up rates (not achievable) | 27.8% | 37.2% | 42.2% | 13.2% | 1.8% | 0% |

What this says, and what it does not:

- **Filling the return leg is what cuts cost.** With sharing, the tempo carried 2.23 extra loads per trip, 46% of return-leg road km carried goods (0% when it returns empty), and vehicle fill rose from 29% to 39% (kg-km over capacity-km). Every sharing rule gets this; the rules differ in what they *print*.
- **Printing the best case breaks.** Rules that assume everyone shows print about 40% to 47% off but would need a top-up in about half of trips.
- **Backhaul prints less and keeps it.** The ceiling a joiner hears is 25.8% and falls to 34.5% once the tempo fills. People who showed saved 41.9%. The reserve tops up in 9.7% of trips and costs 1.4% of driver payout.
- **The record is the lever.** Personal records beat one pooled rate (25.8% vs 18.6% heard). With a longer record (20 to 40 past pledges each) the heard ceiling rises to 26.9% against the oracle's 27.6%.
- **Per trip (SIMULATED):** driver payout ₹829 → ₹1,198 (+44.5%; the extra covers extra km and stops); shippers save ₹1,012 against hiring alone; the reserve pays out about ₹13.
- **The join rule rarely bites here.** Under this rate card 0.8% of pledges paid a flat add-on and 0.5% were told "not on this trip". Its value shows in the replay on the proof page, not in averages.

### The guarantee dial (SIMULATED, main world)

| ε | Ceiling heard when joining | Final ceiling | Saving actually paid | Trips where the reserve tops up | Reserve pays, % of payout |
|---|---|---|---|---|---|
| 5% | 11.0% | 21.5% | 40.9% | 1.1% | 0.2% |
| 15% | 19.7% | 29.7% | 41.3% | 4.5% | 0.7% |
| **25% (default)** | **25.8%** | **34.5%** | **41.9%** | **9.7%** | **1.4%** |
| 35% | 28.8% | 37.1% | 42.6% | 15.5% | 2.3% |

The saving people actually pay barely moves; what moves is the ceiling we are willing to print, and what the reserve costs.

**The result that hurts (day one).** When nobody has a record yet, a cautious 5% dial tells a neighbour about 1% off at the moment they pledge, not enough to make anyone switch. At 25% it is 17%, rising to 27% for everyone once the tempo fills, at a reserve cost of 0.7% of payout in that world. The first person to pledge on an empty tempo hears roughly the solo fare unless their record is strong: the ceiling only falls from there.

### The pledge (SIMULATED, ε 25%)

- At κ = 0.25 the average pledge is about 8% of solo fare (5% for reliable people, 12% for flaky ones) and forfeits come to about ₹51 per trip, 3.8 times what the reserve pays out on average.
- Trip by trip the pledge is not enough on its own: only 43% of top-up trips are covered by their own forfeits (74% at κ = 0.5, 88% at κ = 1). The rest comes out of the pool.
- **A pledge does not stop a determined saboteur.** A lone no-show costs the reserve more than their pledge in 8.3% of cases, worst case ₹277 per trip. What limits it is the record (a no-show raises that person's next pledge and shrinks their ceiling); that feedback is **not simulated**.
- Whether people will actually post a pledge is **untested**. The simulation holds each person's true show-up rate fixed.

### If our assumed numbers are wrong (final ceiling, ε 25%)

Default 34.5%. Per-km rate read from Porter's outstation fares: 33.6% (₹12.4/km, km billed one way), 35.8% (₹24.7/km, round trip), 36.0% (₹26.8/km, from the page's Bangalore to Kolar "fare from" ₹2,000 for 66 km). **Stop fee** ₹0: 40.7%, ₹80: 28.2%. **Vehicle** 750 kg instead of 1,000 kg: 31.0%. The per-km rate barely moves the result; the stop fee and the vehicle size do, and both need a real number from a driver.

## Tests

`npm test` runs 24 tests (Node 22, no dependencies):

- **Planner is exact:** matches brute force on 300 random synthetic instances and 150 instances on the real Kolar road network.
- **Real road distances form a proper metric** after shortest-path closure (triangle inequality), and Alahalli to Kolar is 19.6 road km.
- **Null test:** if everyone is certain to show, our ceiling equals the plain sequential rule and the reserve is never used.
- **Sequential property:** no earlier ceiling ever rises at a join (500 random trips).
- **Ceiling and books:** with the reserve, nobody who shows pays above their ceiling, nobody pays above their solo fare, and payments + reserve = driver payout (1,000 random days).
- **Dial:** the ceiling is non-increasing in ε, and at ε = 5%, 25% and 50% nobody who shows pays above it, no earlier ceiling rises and the books balance (600 days each).
- **Pledge:** size grows with unreliability and is zero when κ = 0; every pledge is either returned or forfeited; anchors leave none; all-show days forfeit nothing; **a pledge never changes any price**; a declared pledge on a load is ignored.
- **Measured property, not a theorem:** every day on which the reserve had to top up also had a no-show (1,500 days at ε 5%, 25% and 35%).
- **Break tests:** a declared or inflated fare is ignored; the dispatcher cannot set a price; same inputs always give the same ceilings.
- **Reliability lever:** the same loads get an equal or bigger ceiling when people are more reliable.
- **Real roads end to end:** on 800 random Kolar days, no earlier ceiling rises, nobody pays above their ceiling, and the books balance.
- Capacity, deadline and ledger checks.

## Run it

```bash
npm test                # 24 tests
npm run harness         # regenerates RESULTS.md, RESULTS_GUARANTEE.md, app/results.json, app/guarantee.json (about 20 s)
npm run serve           # then open http://localhost:8080
```

No build step and no dependencies: plain HTML, CSS and JavaScript modules.

## Layout

```
engine/    planner, rate card, join rule, ceiling, pledge, settlement, show-up record, Kolar road data (shared by app, tests, harness)
app/       console UI, proof page script, speech, read-back text, map, results.json, guarantee.json
harness/   synthetic trip generator, replay harness (run.js) and guarantee/pledge experiments (guarantee.js)
tests/     node:test suites
research/  the pre-build toy check (Python) that motivated the show-up record
```

## Limits (read before judging)

- **Real roads, synthetic demand.** Places and road km are real (OpenStreetMap + OSRM, 13 places). The Kolar point is the town centre; the APMC yard's exact map location was not found. People, loads and reliabilities are synthetic. Map lines are drawn straight between stops.
- **No field data.** We have not spoken to drivers, shippers or shopkeepers about this prototype, and nothing here is a measurement of any person, app or trip. Pledge acceptance is untested.
- **Rate card.** Base fare ₹230 is the figure on Porter's Bangalore Tata Ace page (**CITED-APPROX**; the page lists it as including 1 km). ₹16/km is **ASSUMED**: it sits inside a ₹12.4 to ₹24.7 per km bracket that we fitted from two outstation examples on the same site; the page does not state its billing basis and its own listings disagree with each other (see CITATIONS.md), so we also ran ₹26.8/km. The ₹40 stop fee and the 1,000 kg capacity (Porter's Ace is 750 kg) are **ASSUMED**. The stop fee is the most sensitive input.
- **First joiner problem.** The first pledge on an empty tempo usually hears close to the solo fare, because its own pool may not form. The ceiling only falls from there.
- **Pledge does not close every gap** and does not stop a determined saboteur (see above).
- **Map tiles and Leaflet** load from the internet; offline, the app draws its own map.
- **Voice.** Speech input uses the browser's built-in recognition (works in Chrome on Android; not in every browser). Hindi and Kannada read-back lines need review by a native speaker. Not yet tested on a low-cost phone.
- **No money moves.** There are no payments, accounts or real phone numbers in this prototype. How a pledge is held (UPI, a dispatcher's ledger, a credit against the next fare) and who funds the reserve in practice are not built.
- **Scale of the exact planner:** up to 7 joiner loads per tempo day on a phone.

## Licence

MIT. See [LICENSE](LICENSE). Note: the event's rules (section 7) say projects developed during Tech4Bharat remain the intellectual property of the respective partner; we have asked the organisers what that means for this repository.
