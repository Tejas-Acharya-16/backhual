# Pre-build toy check

`toy_quote.py` (Python 3 + NumPy) was run on 27 Nov 2026 before the engine existed, on abstract ASSUMED inputs (driver's marginal cost = 0.30 of each joiner's solo fare; half the people show 95% of the time, half 55%; 1 to 3 joiners). Output on seed 11:

| Quote policy | Promised discount | Promise broken in | Reserve, % of payout |
|---|---|---|---|
| No promise | 0.00% | 0.00% | 0.00 |
| Assume everyone shows | 34.75% | 41.96% | 7.66 |
| Pooled show-up belief | 6.92% | 0.51% | 0.10 |
| Personal show-up belief | 8.68% | 0.47% | 0.07 |
| Personal belief + conformal margin | 8.68% | 0.47% | 0.07 |
| Oracle (true rates) | 19.09% | 2.65% | 0.43 |

What we took from it: knowing each person's show-up rate is the lever; a conformal calibration margin added nothing (0.0000), so it is not in the product. The engine-based harness (`npm run harness`) supersedes these numbers.
