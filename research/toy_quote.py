import numpy as np, itertools
rng = np.random.default_rng(11)
EPS, LAM = 0.05, 0.30          # LAM = driver's marginal cost per rupee of joiner solo fare (ASSUMED)
P_REL, P_FLAKY = 0.95, 0.55    # true show-up rates, half the people each (ASSUMED)

def make(n):
    k = rng.integers(1, 4, n)                      # 1..3 pledged joiners
    sA = rng.uniform(2000, 3000, n)                # anchor solo fare (ASSUMED)
    s = np.zeros((n, 3)); p = np.ones((n, 3)); ph = np.ones((n, 3))
    for j in range(3):
        on = k > j
        s[on, j] = sA[on] * rng.uniform(0.3, 0.8, on.sum())
        p[on, j] = np.where(rng.random(on.sum()) < 0.5, P_REL, P_FLAKY)
        m = rng.integers(2, 10, on.sum())          # past pledges observed for this person
        sh = rng.binomial(m, p[on, j])
        ph[on, j] = (sh + 1) / (m + 2)             # Beta(1,1) posterior mean
    return sA, s, p, ph

SC = np.array(list(itertools.product([0, 1], repeat=3)), float)   # 8 show patterns

def ratio(sA, s, show):
    X = (s * show).sum(-1)
    return (sA + LAM * X) / (sA + X)

def plain_quote(sA, s, pbel):
    # exact enumeration of show patterns under BELIEVED show-up probs; returns (1-EPS) quantile of r
    n = len(sA)
    pr = np.prod(np.where(SC[None] == 1, pbel[:, None, :], 1 - pbel[:, None, :]), axis=2)   # n x 8
    r = ratio(sA[:, None], s[:, None, :], SC[None])                                          # n x 8
    o = np.argsort(r, axis=1)
    rs = np.take_along_axis(r, o, 1); cs = np.cumsum(np.take_along_axis(pr, o, 1), 1)
    idx = (cs >= 1 - EPS - 1e-12).argmax(1)
    return rs[np.arange(n), idx]

def real(sA, s, p):
    show = (rng.random(p.shape) < p).astype(float)
    return ratio(sA, s, show), show

def report(name, q, r, sA, s, show):
    sf = r > q + 1e-12
    S = sA + (s * show).sum(1); D = sA + LAM * (s * show).sum(1)
    reserve = np.maximum(r - q, 0) * S / D
    print(f"{name:34s} promised discount {100*(1-q).mean():5.2f}%  shortfall freq {100*sf.mean():5.2f}%  reserve {100*reserve.mean():5.2f}% of payout")

# calibration set + test set
cal = make(6000); tst = make(30000)
rc, _ = real(cal[0], cal[1], cal[2]); rt, sh_t = real(tst[0], tst[1], tst[2])
pool = np.concatenate([cal[3][cal[1] > 0]]).mean()          # one pooled belief for everybody
print(f"target shortfall eps = {100*EPS:.0f}%   pooled belief p = {pool:.3f}")
sA, s, p, ph = tst
qs = {}
qs["no promise (status quo, q=1)"] = np.ones(len(sA))
qs["assume everyone shows"]        = ratio(sA, s, (s > 0).astype(float))
qs["pooled belief (not personal)"] = plain_quote(sA, s, np.where(s > 0, pool, 1.0))
qs["personal belief, uncalibrated"] = plain_quote(sA, s, ph)
qp = plain_quote(cal[0], cal[1], cal[3])
sc = np.sort(rc - qp); n = len(sc); kk = int(np.ceil((n + 1) * (1 - EPS))) - 1
marg = sc[min(kk, n - 1)]
qs["personal belief + conformal margin"] = np.minimum(qs["personal belief, uncalibrated"] + marg, 1.0)
qs["oracle (true p known)"]        = plain_quote(sA, s, p)
for k_, q in qs.items(): report(k_, q, rt, sA, s, sh_t)
print(f"conformal margin added = {marg:.4f}")
