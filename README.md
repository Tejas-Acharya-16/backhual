# Backhaul

**Fill a tempo's empty return trip with a price promise that holds even when a neighbour does not show up.**

Tech4Bharat · GAVS 2026 · Theme: Rural FMCG and logistics · Problem 5.3: *Rural freight moves half-empty, late and at high cost.*
Team **late smashers**: Tejas, Devansh Awasthi, Satyajeet.

- **Live app (dispatcher console):** https://tejas-acharya-16.github.io/backhaul/
- **Proof page (same trips, same no-shows, different rules):** https://tejas-acharya-16.github.io/backhaul/proof.html

> Everything in this prototype runs on a **synthetic** corridor with **synthetic** people and an **assumed** rate card. No real money moves. Results are **SIMULATED**. We have not yet measured anything in a real village.

---

## The problem, in one moment

A small tempo has been hired to carry one farmer's produce from the village to the market yard. It comes back empty. In the next hamlet, a shop owner needs a few sacks of stock brought back, and a neighbour has 150 kg for the same market. Nobody can safely promise them a lower fare: if one of them does not turn up, the shared cost rises and the promise breaks. So nobody promises, and the tempo returns empty.

## How it works

```mermaid
flowchart LR
  A[Anchor trip<br/>already hired] --> B[Roll call<br/>dispatcher phones neighbours<br/>speech in, tap to confirm]
  B --> C[Exact planner<br/>both legs, capacity,<br/>deadlines]
  C --> D[Price rule<br/>no earlier fare may rise]
  D --> E[Promise<br/>from each person's<br/>show-up record]
  E --> F[Trip day<br/>who showed?]
  F --> G[Settle<br/>reserve pays any gap]
  G --> H[Spoken receipt<br/>+ record updated]
  H -. better record, bigger promise .-> E
```

1. **Anchor.** Someone has already hired the tempo from the village (V) to the market (M).
2. **Roll call.** A village dispatcher (a local micro-entrepreneur) takes pledges by phone: who, from where, to where, how many kg. Weight can be spoken; the number is shown back and only used after the dispatcher taps *Check price*.
3. **Plan.** An exact pickup-and-delivery planner (dynamic programme over stop sets, verified against brute force) plans both legs with capacity, the anchor's market deadline and any delivery deadlines.
4. **Price rule (reused).** Each load's *solo fare* comes from a system rate card, never from what anyone declares. The anchor and joiners share the driver's payout in proportion to solo fares. A newcomer is admitted only if **no earlier promise rises**; otherwise it may pay a flat add-on equal to the extra cost it causes, or is offered the next trip.
5. **Promise (ours).** The shared rate promised is the 95th-percentile rate over every pattern of who might not show up, weighted by **each person's own show-up record**. On the day, if the real rate comes out higher, a **reserve** pays the gap, so nobody pays above their promise.
6. **Receipt.** Fares are read aloud (English, Hindi, Kannada) with the numbers that produced them, and the show-up record is updated, so reliable people earn bigger promises next time.

The model never sets a price. Speech recognition and read-aloud use the phone browser's built-in speech services; the planner and the rules decide every number. The whole engine runs on the phone, so the app works with a weak connection once loaded.

## What is reused and what is ours

| Reused (cited in [CITATIONS.md](CITATIONS.md)) | Ours |
|---|---|
| "An earlier customer's cost never rises when someone joins" (sequential individual rationality; proportional online cost sharing) | A promise that also survives **no-shows**: quantile over show-up patterns + reserve |
| Shared fares guaranteed up front (ride-hailing) | Promise computed from **each person's show-up record**, for a thin rural market |
| Village-entrepreneur aggregation (agriculture programmes) | Exact planner for **both legs** of one tempo day, on a phone |
| Pickup-and-delivery routing (operations research) | Voice-first roll call and spoken receipts for people who do not read |
| | A **replay harness** that compares rules on identical trips and no-shows |

We do **not** claim a new mechanism. We claim a tested combination for a setting the cited work does not address.

## Results (SIMULATED)

2,000 synthetic trips; every rule sees the same pledges in the same order and the same no-shows. Full table, sensitivity runs and assumptions: [RESULTS.md](RESULTS.md). Regenerate with `npm run harness`.

| Rule | Promised saving | Saving actually paid | Trips where the promise needs a top-up | Top-up cost (% of driver payout) | Trips where an earlier fare rose at a join |
|---|---|---|---|---|---|
| Plain re-split, assumes everyone shows | 49.8% | 42.9% | 52.3% (broken, no reserve) | 10.1% | 13.0% |
| Sequential rule, assumes everyone shows | 49.9% | 43.0% | 52.4% (broken, no reserve) | 10.2% | 0% |
| Sequential + one pooled show-up rate + reserve | 20.8% | 43.2% | 1.2% | 0.3% | 0% |
| **Backhaul** (personal record + reserve) | **22.7%** | **43.1%** | **1.0%** | **0.2%** | **0%** |
| Oracle: true show-up rates (not achievable) | 32.3% | 43.4% | 3.0% | 0.5% | 0% |

What this says, and what it does not:

- **Filling the return leg is what cuts cost.** With sharing, the tempo carried 2.23 extra loads per trip, 47% of return-leg km carried goods (0% when it returns empty), and vehicle fill rose from 27% to 38% (kg-km over capacity-km). Every sharing rule gets this; the rules differ in what they *promise*.
- **Promising the best case breaks.** Rules that assume everyone shows promise about 50% off but would need a top-up in about half of trips.
- **Backhaul promises less and keeps it.** It promises 22.7%, pays out about the same saving as everyone else (43.1%), and the reserve costs 0.2% of driver payout.
- **The record is the lever.** Personal records beat one pooled rate by 1.9 points of promised saving. With a longer record (20 to 40 past pledges each) the promise rises from 22.7% to 27.6%, closer to the oracle's 31.5%.
- **The join rule rarely bites here.** Under this assumed rate card only 0.2% of pledges paid a flat add-on and 0.5% were refused. Its value shows in the replay on the proof page, not in averages.
- These are simulation results on assumed inputs. They are not a measurement of any village, app or person.

## Tests

`npm test` runs 13 tests (Node 20+, no dependencies):

- **Planner is exact:** matches brute force on 300 random small instances (feasible and infeasible).
- **Null test:** if everyone is certain to show, our promise equals the plain sequential rule and the reserve is never used.
- **Sequential property:** no earlier promise ever rises at a join (500 random trips).
- **Promise and books:** with the reserve, nobody who shows pays above their promise, nobody pays above their solo fare, and payments + reserve = driver payout (1,000 random days).
- **Break tests:** a declared or inflated fare is ignored; the dispatcher cannot set a price; same inputs always give the same promises.
- **Reliability lever:** the same loads get an equal or bigger promise when people are more reliable.
- Capacity, deadline and ledger checks.

## Run it

```bash
npm test                # 13 tests
npm run harness         # regenerates RESULTS.md and app/results.json (about 5 s)
npm run serve           # then open http://localhost:8080
```

No build step and no dependencies: plain HTML, CSS and JavaScript modules.

## Layout

```
engine/    planner, rate card, price rule, promise, settlement, show-up record (shared by app, tests, harness)
app/       console UI, proof page script, speech, read-back text, map, results.json
harness/   synthetic trip generator and replay harness
tests/     node:test suites
research/  the pre-build toy check (Python) that motivated the show-up record
```

## Limits (read before judging)

- **Synthetic corridor and people.** No real map, no real users yet. A real road network needs an open map extract; this sandbox could not reach map services.
- **No field data yet.** We have not yet spoken to drivers, shippers or shopkeepers about this prototype. The field plan and decision rules are in our brief.
- **Assumed rate card.** All rupee values come from an editable rate card; they are not market rates.
- **Voice.** Speech input uses the browser's built-in recognition (works in Chrome on Android; not in every browser). Hindi and Kannada read-back lines need review by a native speaker. Not yet tested on a low-cost phone.
- **No money moves.** There are no payments, accounts or real phone numbers in this prototype. Who funds the reserve in practice (a small levy on shared savings is our hypothesis) is untested.
- **Scale of the exact planner:** up to 7 joiner loads per tempo day on a phone.

## Licence

MIT. See [LICENSE](LICENSE). Note: the event's rules (section 7) say projects developed during Tech4Bharat remain the intellectual property of the respective partner; we have asked the organisers what that means for this repository.
