// Show-up ledger: how often each person showed up when they pledged a load.
// Belief = Beta posterior mean, (shown + a) / (pledged + a + b).

export function belief(entry, prior = { a: 1, b: 1 }) {
  const shown = entry?.shown ?? 0;
  const pledged = entry?.pledged ?? 0;
  return (shown + prior.a) / (pledged + prior.a + prior.b);
}

/** Return a new ledger with one day's outcome recorded for every joiner pledge. */
export function recordDay(ledger, members, shownIds) {
  const next = structuredClone(ledger);
  for (const m of members) {
    if (m.kind === 'anchor') continue;
    const pid = m.load.personId;
    if (!pid) continue;
    const e = next[pid] || { pledged: 0, shown: 0 };
    e.pledged += 1;
    if (shownIds.has(m.load.id)) e.shown += 1;
    next[pid] = e;
  }
  return next;
}
