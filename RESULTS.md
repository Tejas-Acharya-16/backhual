# RESULTS

**Label: SIMULATED.** Synthetic corridor (not a real place), ASSUMED inputs, 2000 trips, seeds 1000 to 2999. Regenerate with `npm run harness`. Generated 2026-11-27T17:41:49.628Z.

Every policy sees the same trips, the same pledges in the same order, and the same show-ups.

| Policy | Loads carried per trip | Return-leg km with goods on board | Vehicle fill (kg-km / capacity-km) | Promised saving vs solo | Saving actually paid | Trips where the promise needs a top-up | Top-up needed, % of driver payout | Trips where an earlier fare rose at a join |
|---|---|---|---|---|---|---|---|---|
| Anchor only (tempo returns empty) | 0.00 | 0.0% | 27.4% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| Plain re-split, assumes everyone shows | 2.23 | 47.2% | 37.8% | 49.8% | 42.9% | 52.3% | 10.1% | 13.0% |
| Sequential rule, assumes everyone shows | 2.23 | 47.1% | 37.9% | 49.9% | 43.0% | 52.4% | 10.2% | 0.0% |
| Sequential rule + one pooled show-up rate + reserve | 2.23 | 47.1% | 37.9% | 20.8% | 43.2% | 1.2% | 0.3% | 0.0% |
| Backhaul: sequential rule + personal show-up record + reserve | 2.23 | 47.2% | 37.9% | 22.7% | 43.1% | 1.0% | 0.2% | 0.0% |
| Oracle: true show-up rates known (not achievable) | 2.23 | 47.1% | 37.9% | 32.3% | 43.4% | 3.0% | 0.5% | 0.0% |

How to read it:

- "Promise needs a top-up": on the day, the shared fare came out above what was promised. Without a reserve (rows 2 and 3) that promise is simply broken. With a reserve (rows 4 to 6) the reserve pays the difference, and the "top-up needed" column is what the reserve costs.
- Backhaul targets a top-up in at most 5.0% of trips. Its show-up beliefs come from a short record (2 to 9 past pledges), so the realised rate can differ from the target; the table shows what actually happened.
- The pooled rate used in row 4 is 0.672 (average of everyone's record).
- Driver payout is 32.9% above the anchor-only day under Backhaul (extra km and stops are paid).
- Under Backhaul, 0.2% of pledges paid a flat add-on and 0.5% were told "not on this trip".

## Sensitivity: how reliable people are, and how long their record is

| Setting | Policy | Promised saving | Saving actually paid | Trips needing a top-up | Top-up, % of payout |
|---|---|---|---|---|---|
| Everyone reliable (95%) | Sequential rule, assumes everyone shows | 49.8% | 48.3% | 14.9% | 2.3% |
| Everyone reliable (95%) | Backhaul: sequential rule + personal show-up record + reserve | 31.1% | 48.4% | 0.2% | 0.0% |
| Everyone reliable (95%) | Oracle: true show-up rates known (not achievable) | 43.3% | 49.0% | 3.9% | 0.7% |
| Everyone flaky (55%) | Sequential rule, assumes everyone shows | 49.8% | 35.4% | 75.4% | 19.4% |
| Everyone flaky (55%) | Backhaul: sequential rule + personal show-up record + reserve | 10.6% | 35.7% | 1.6% | 0.3% |
| Everyone flaky (55%) | Oracle: true show-up rates known (not achievable) | 12.1% | 35.8% | 1.2% | 0.3% |
| Half reliable, half flaky, but a longer record (20 to 40 past pledges each) | Sequential rule, assumes everyone shows | 49.8% | 43.0% | 52.3% | 10.0% |
| Half reliable, half flaky, but a longer record (20 to 40 past pledges each) | Backhaul: sequential rule + personal show-up record + reserve | 27.6% | 43.2% | 1.6% | 0.3% |
| Half reliable, half flaky, but a longer record (20 to 40 past pledges each) | Oracle: true show-up rates known (not achievable) | 31.5% | 43.3% | 2.1% | 0.4% |

## Assumptions (all ASSUMED)

- joinersPerTrip: 1 to 5 pledges, uniformly
- direction: half outbound (hamlet to market side), half return (market side to hamlet)
- weightKg: 60 to 300 kg per joiner load; anchor 400 to 700 kg
- deadlines: anchor must reach the market by 09:00; half of outbound produce loads must be delivered by 10:00
- reliability: each person is reliable (shows 95% of the time) or flaky (55%) with equal chance
- history: each person has 2 to 9 past pledges in the ledger, outcomes drawn from their true rate
- shows: on the day each joiner shows with their true rate, drawn once and shared by every policy
- Rate card and vehicle: {"baseRs":250,"perKmRs":16,"stopFeeRs":40,"minShareOfHire":0.6}, {"capacityKg":1000,"speedKmh":25,"serviceMin":10,"startMin":360,"endMin":1080}

Replay trip for the proof page: seed 1011. Runtime 5.1 s.
