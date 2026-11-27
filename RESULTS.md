# RESULTS

**Label: SIMULATED.** Real villages and real road distances around Kolar, Karnataka (OpenStreetMap + OSRM); synthetic demand and ASSUMED inputs; 2000 trips, seeds 1000 to 2999. Regenerate with `npm run harness`. Generated 2026-11-27T18:04:08.908Z.

Every policy sees the same trips, the same pledges in the same order, and the same show-ups.

| Policy | Loads carried per trip | Return-leg km with goods on board | Vehicle fill (kg-km / capacity-km) | Promised saving vs solo | Saving actually paid | Trips where the promise needs a top-up | Top-up needed, % of driver payout | Trips where an earlier fare rose at a join |
|---|---|---|---|---|---|---|---|---|
| Anchor only (tempo returns empty) | 0.00 | 0.0% | 28.7% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| Plain re-split, assumes everyone shows | 2.24 | 46.2% | 39.4% | 47.8% | 41.0% | 53.2% | 9.7% | 12.5% |
| Sequential rule, assumes everyone shows | 2.24 | 46.1% | 39.5% | 47.8% | 41.0% | 53.1% | 9.8% | 0.0% |
| Sequential rule + one pooled show-up rate + reserve | 2.23 | 46.1% | 39.5% | 19.7% | 41.3% | 1.3% | 0.2% | 0.0% |
| Backhaul: sequential rule + personal show-up record + reserve | 2.23 | 46.1% | 39.4% | 21.6% | 41.2% | 1.1% | 0.2% | 0.0% |
| Oracle: true show-up rates known (not achievable) | 2.23 | 46.0% | 39.5% | 30.9% | 41.4% | 3.1% | 0.4% | 0.0% |

How to read it:

- "Promise needs a top-up": on the day, the shared fare came out above what was promised. Without a reserve (rows 2 and 3) that promise is simply broken. With a reserve (rows 4 to 6) the reserve pays the difference, and the "top-up needed" column is what the reserve costs.
- Backhaul targets a top-up in at most 5.0% of trips. Its show-up beliefs come from a short record (2 to 9 past pledges), so the realised rate can differ from the target; the table shows what actually happened.
- The pooled rate used in row 4 is 0.672 (average of everyone's record).
- Driver payout is 43.8% above the anchor-only day under Backhaul (extra km and stops are paid).
- Under Backhaul, 0.2% of pledges paid a flat add-on and 0.3% were told "not on this trip".

## Sensitivity: how reliable people are, and how long their record is

| Setting | Policy | Promised saving | Saving actually paid | Trips needing a top-up | Top-up, % of payout |
|---|---|---|---|---|---|
| Everyone reliable (95%) | Sequential rule, assumes everyone shows | 47.7% | 46.3% | 14.8% | 2.1% |
| Everyone reliable (95%) | Backhaul: sequential rule + personal show-up record + reserve | 29.6% | 46.3% | 0.2% | 0.0% |
| Everyone reliable (95%) | Oracle: true show-up rates known (not achievable) | 41.2% | 46.8% | 3.4% | 0.6% |
| Everyone flaky (55%) | Sequential rule, assumes everyone shows | 47.7% | 33.8% | 76.1% | 18.3% |
| Everyone flaky (55%) | Backhaul: sequential rule + personal show-up record + reserve | 10.1% | 34.1% | 1.5% | 0.3% |
| Everyone flaky (55%) | Oracle: true show-up rates known (not achievable) | 11.5% | 34.1% | 1.7% | 0.3% |
| Half reliable, half flaky, but a longer record (20 to 40 past pledges each) | Sequential rule, assumes everyone shows | 47.5% | 41.0% | 51.8% | 9.4% |
| Half reliable, half flaky, but a longer record (20 to 40 past pledges each) | Backhaul: sequential rule + personal show-up record + reserve | 26.3% | 41.3% | 1.7% | 0.3% |
| Half reliable, half flaky, but a longer record (20 to 40 past pledges each) | Oracle: true show-up rates known (not achievable) | 30.2% | 41.3% | 2.2% | 0.3% |

## Assumptions (all ASSUMED)

- joinersPerTrip: 1 to 5 pledges, uniformly
- corridor: real villages and real road distances around Kolar, Karnataka (OpenStreetMap + OSRM); the tempo is based in Alahalli and the anchor goes to Kolar town
- direction: half outbound (a village to the market), half return (the market to a village)
- weightKg: 60 to 300 kg per joiner load; anchor 400 to 700 kg
- deadlines: anchor must reach the market by 09:00; half of outbound produce loads must be delivered by 10:00
- reliability: each person is reliable (shows 95% of the time) or flaky (55%) with equal chance
- history: each person has 2 to 9 past pledges in the ledger, outcomes drawn from their true rate
- shows: on the day each joiner shows with their true rate, drawn once and shared by every policy
- Rate card and vehicle: {"baseRs":250,"perKmRs":16,"stopFeeRs":40,"minShareOfHire":0.6}, {"capacityKg":1000,"speedKmh":25,"serviceMin":10,"startMin":360,"endMin":1080}

Replay trip for the proof page: seed 1005. Runtime 5.1 s.
