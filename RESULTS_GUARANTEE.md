# RESULTS: the guarantee dial and the show-up pledge

**Label: SIMULATED.** Real Kolar villages and road distances (OpenStreetMap + OSRM); synthetic demand; ASSUMED rate card and reliability mix; 2000 trips per cell, seeds from 1000. Regenerate with `npm run harness`. Generated 2026-12-05T19:27:46.695Z.

Defaults now: guarantee dial ε = 25%, pledge strength κ = 0.25, base fee ₹230 (CITED-APPROX), ₹16/km, ₹40/stop (ASSUMED).

## 1. The dial: what a bolder promise buys and what it costs

ε is the share of trips where we accept that the reserve tops a promise up. Whoever shows up pays at most their quote at every ε (tested at 5%, 25% and 50%); ε moves the printed promise and what the reserve costs. "Saving paid" is what people actually paid on the day against their solo fare.

| ε | Ceiling heard when joining | Final ceiling after the last pledge (everyone) | Saving actually paid | Trips where the reserve tops up | Reserve pays per trip | …as % of driver payout | Pledges forfeited per trip | Forfeits ÷ reserve outflow | Reserve seed float needed (p95) |
|---|---|---|---|---|---|---|---|---|---|
| 5% | 11.0% | 21.5% | 40.9% | 1.1% | ₹1.4 | 0.2% | ₹51 | 35.8× | ₹0 |
| 10% | 15.8% | 26.6% | 41.1% | 2.9% | ₹3.4 | 0.4% | ₹51 | 15.2× | ₹9 |
| 15% | 19.7% | 29.7% | 41.3% | 4.5% | ₹6.3 | 0.7% | ₹51 | 8.2× | ₹84 |
| 25% (default) | 25.8% | 34.5% | 41.9% | 9.7% | ₹13.4 | 1.4% | ₹51 | 3.8× | ₹162 |
| 35% | 28.8% | 37.1% | 42.6% | 15.5% | ₹22.6 | 2.3% | ₹51 | 2.3× | ₹284 |

Reading it: the saving people actually pay barely moves (about 41% to 43%); what moves is the ceiling we are willing to print. The ceiling a neighbour hears at the moment they pledge is 11% at ε = 5% and 26% at ε = 25%; the very first pledge on an empty tempo hears 0% and 15% (the solo fare unless their record is strong), and every ceiling only falls from there. The price of the bigger promise is the reserve: ₹13.4 per trip (1.4% of driver payout) at the default.

"Reserve seed float" is how far the reserve's balance dips below its start, in 95% of 300 random orderings of these trips, when forfeits come in and top-ups go out (default pledge strength).

## 2. Do forfeits and top-ups arrive together?

At every ε above, **100% of the trips where the reserve had to top up were trips where somebody did not show**. So forfeits and gaps arrive on the same trip. Whether that trip's forfeits are *enough* is a separate question: see the "own forfeits cover the gap" column in section 3. This is a measured property of these synthetic days (it is tested on 1,500 days in `tests/token.test.js`), not a theorem.

## 3. Pledge strength κ (pledge = κ × (1 − belief) × solo fare), at ε = 25%

| κ | Average pledge, % of solo fare (reliable / flaky) | Forfeits per trip | Forfeits ÷ reserve outflow | Top-up trips whose own forfeits cover the gap | Lone no-show costs the reserve more than their pledge, in | Worst single case |
|---|---|---|---|---|---|---|
| 0 | 0.0% (0.0% / 0.0%) | ₹0 | n/a | 0% | 11.3% of cases | ₹298 |
| 0.1 | 3.3% (1.8% / 4.7%) | ₹20 | 1.5× | 21% | 9.8% of cases | ₹287 |
| 0.25 | 8.2% (4.6% / 11.8%) | ₹51 | 3.8× | 43% | 8.3% of cases | ₹277 |
| 0.5 | 16.4% (9.2% / 23.5%) | ₹102 | 7.6× | 74% | 6.5% of cases | ₹262 |
| 1 | 32.8% (18.4% / 47.1%) | ₹204 | 15.2× | 88% | 4.6% of cases | ₹234 |

On average the forfeits pay for the reserve several times over, but trip by trip they only do so for the share of top-up trips shown; the rest is paid out of the pool. The last two columns are the attack test: one person pledges and stays away while everyone else shows. A pledge does **not** stop a determined saboteur: in the cases where the gap exceeds their pledge the reserve loses the difference, at most the "worst single case" here. What limits it is the record: every no-show lowers that person's belief, which raises their next pledge and shrinks what they can be promised. That feedback is **not simulated** here.

## 4. Who the people are, and the day-one problem

| World | ε | Ceiling heard when joining | First pledge hears | Final ceiling (everyone) | Saving actually paid | Reserve tops up in | Reserve pays, % of payout |
|---|---|---|---|---|---|---|---|
| Half reliable, half flaky (main) | 5% | 11.0% | 0.0% | 21.5% | 40.9% | 1.1% | 0.2% |
| Half reliable, half flaky (main) | 25% | 25.8% | 15.0% | 34.5% | 41.9% | 9.7% | 1.4% |
| Everyone reliable (95%) | 5% | 17.2% | 0.0% | 29.3% | 46.3% | 0.2% | 0.0% |
| Everyone reliable (95%) | 25% | 34.7% | 28.0% | 41.4% | 46.7% | 4.9% | 0.5% |
| Everyone flaky (55%) | 5% | 3.8% | 0.0% | 10.4% | 34.4% | 1.6% | 0.3% |
| Everyone flaky (55%) | 25% | 16.7% | 3.5% | 26.9% | 37.1% | 18.1% | 3.3% |
| Day one: nobody has a record yet | 5% | 1.1% | 0.0% | 5.4% | 40.6% | 0.1% | 0.0% |
| Day one: nobody has a record yet | 25% | 17.2% | 0.0% | 27.3% | 41.2% | 4.2% | 0.7% |

**The result that hurts:** on day one, when nobody has a record, a cautious 5% promise tells a neighbour 1% off the solo fare at the moment they pledge: not enough to make anyone switch. With a flaky crowd it is 4%. The dial is what makes day one worth launching (17% at 25%, rising to 27% for everyone once the tempo fills), at a reserve cost of 0.7% of payout in that world. The price of that is a reserve that is called more often when the crowd is flaky: 18% of trips and 3.3% of payout.

## 5. Does it hold if our assumed numbers are wrong?

Main world, ε = 25%, 2000 trips each.

| Input changed | Ceiling heard when joining | Final ceiling (everyone) | Saving actually paid | Reserve tops up in | Reserve pays, % of payout |
|---|---|---|---|---|---|
| Default: ₹230 + ₹16/km, ₹40/stop, 1000 kg | 25.8% | 34.5% | 41.9% | 9.7% | 1.4% |
| Porter fit if its km are one-way: ₹230 + ₹12.4/km | 25.1% | 33.6% | 40.8% | 9.7% | 1.3% |
| Porter fit if its km are round-trip: ₹230 + ₹24.7/km | 26.8% | 35.8% | 43.5% | 9.6% | 1.5% |
| Porter "fare from" for Bangalore to Kolar, ₹2,000 for 66 km: ₹230 + ₹26.8/km | 26.9% | 36.0% | 43.7% | 9.6% | 1.5% |
| Stop fee ₹0 | 30.5% | 40.7% | 49.4% | 9.7% | 1.7% |
| Stop fee ₹80 | 21.1% | 28.2% | 34.5% | 9.7% | 1.1% |
| Vehicle 750 kg (the Tata Ace on Porter's page) | 23.0% | 31.0% | 38.6% | 9.8% | 1.5% |

The three readings of Porter's outstation fares (the page does not state its billing basis, and its own listings disagree: Ramanagara is 62 km from ₹1,752 in one place and 48 km from ₹1,300 in another) barely move the result. The **stop fee** and the **vehicle size** do: both are assumed and need a real number from a driver.

## Not claimed

- Nothing here says people will post a pledge, or that a pledge changes whether they show. The simulation holds each person's true show-up rate fixed.
- How a pledge is held (UPI, a dispatcher's ledger, a credit against the next fare) is not built.
- Demand, reliability mix, deadlines and the rate card are assumptions, not measurements of Kolar.

Runtime 13.8 s.
