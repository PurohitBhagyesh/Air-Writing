import { describe, expect, it } from 'vitest';
import {
  parseCheckArgs,
  shouldRunPrCheck,
  summarizePrStatus,
} from './check-domain-pr.mjs';

describe('check-domain-pr', () => {
  it('parses --every=3 and --force flags', () => {
    expect(parseCheckArgs(['--every=3'])).toEqual({ every: 3, force: false });
    expect(parseCheckArgs(['--force'])).toEqual({ every: 1, force: true });
  });

  it('runs the PR check only on every 3rd commit unless forced or already merged', () => {
    const every = 3;
    const c1 = shouldRunPrCheck({ count: 0, merged: false }, every, false);
    expect(c1).toEqual({ shouldCheck: false, reason: 'cadence-skip', nextCount: 1 });

    const c2 = shouldRunPrCheck({ count: 1, merged: false }, every, false);
    expect(c2).toEqual({ shouldCheck: false, reason: 'cadence-skip', nextCount: 2 });

    const c3 = shouldRunPrCheck({ count: 2, merged: false }, every, false);
    expect(c3).toEqual({ shouldCheck: true, reason: 'cadence-hit', nextCount: 3 });

    const c4 = shouldRunPrCheck({ count: 3, merged: false }, every, false);
    expect(c4).toEqual({ shouldCheck: false, reason: 'cadence-skip', nextCount: 4 });

    const mergedSkip = shouldRunPrCheck({ count: 2, merged: true }, every, false);
    expect(mergedSkip.shouldCheck).toBe(false);
    expect(mergedSkip.reason).toBe('already-merged');
  });

  it('summarizes pending, approved, changes-requested, and merged PR states', () => {
    expect(
      summarizePrStatus({ state: 'open', merged: false }, []).status
    ).toBe('pending');

    const approved = summarizePrStatus(
      { state: 'open', merged: false },
      [{ state: 'APPROVED', user: { login: 'maintainer1' } }]
    );
    expect(approved.status).toBe('approved');
    expect(approved.approved).toBe(true);
    expect(approved.merged).toBe(false);

    const changes = summarizePrStatus(
      { state: 'open', merged: false },
      [
        { state: 'APPROVED', user: { login: 'maintainer1' } },
        { state: 'CHANGES_REQUESTED', user: { login: 'maintainer2' } },
      ]
    );
    expect(changes.status).toBe('changes-requested');
    expect(changes.approved).toBe(false);

    const merged = summarizePrStatus({ state: 'closed', merged: true }, []);
    expect(merged.status).toBe('merged');
    expect(merged.merged).toBe(true);
  });
});
