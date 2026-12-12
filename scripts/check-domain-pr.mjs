import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PR_NUMBER = 65435;
export const PR_URL = `https://github.com/is-a-dev/register/pull/${PR_NUMBER}`;
const PR_API_URL = `https://api.github.com/repos/is-a-dev/register/pulls/${PR_NUMBER}`;
const REVIEWS_API_URL = `${PR_API_URL}/reviews`;

export function parseCheckArgs(argv) {
  let every = 1;
  let force = false;
  for (const arg of argv) {
    if (arg === '--force') {
      force = true;
    } else if (arg.startsWith('--every=')) {
      const parsed = Number.parseInt(arg.slice('--every='.length), 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        every = parsed;
      }
    }
  }
  return { every, force };
}

export function shouldRunPrCheck(state, every, force) {
  if (state.merged && !force) {
    return { shouldCheck: false, reason: 'already-merged', nextCount: state.count };
  }
  if (force) {
    return { shouldCheck: true, reason: 'forced', nextCount: state.count };
  }
  const nextCount = state.count + 1;
  return {
    shouldCheck: nextCount % every === 0,
    reason: nextCount % every === 0 ? 'cadence-hit' : 'cadence-skip',
    nextCount,
  };
}

export function summarizePrStatus(prData, reviewsData) {
  const reviews = Array.isArray(reviewsData) ? reviewsData : [];
  const approvals = reviews.filter((r) => r && r.state === 'APPROVED').map((r) => r.user?.login).filter(Boolean);
  const changesRequested = reviews.filter((r) => r && r.state === 'CHANGES_REQUESTED').map((r) => r.user?.login).filter(Boolean);

  if (prData.merged) {
    return {
      status: 'merged',
      approved: true,
      merged: true,
      message: `PR #${PR_NUMBER} is MERGED (${PR_URL}). air-writing.is-a.dev DNS is ready to verify on Vercel.`,
    };
  }
  if (approvals.length > 0 && changesRequested.length === 0) {
    return {
      status: 'approved',
      approved: true,
      merged: false,
      message: `PR #${PR_NUMBER} is APPROVED by ${approvals.join(', ')} and awaiting merge (${PR_URL}).`,
    };
  }
  if (changesRequested.length > 0) {
    return {
      status: 'changes-requested',
      approved: false,
      merged: false,
      message: `PR #${PR_NUMBER} has CHANGES REQUESTED by ${changesRequested.join(', ')} (${PR_URL}).`,
    };
  }
  if (prData.state === 'closed') {
    return {
      status: 'closed',
      approved: false,
      merged: false,
      message: `PR #${PR_NUMBER} was closed without merge (${PR_URL}).`,
    };
  }
  return {
    status: 'pending',
    approved: false,
    merged: false,
    message: `PR #${PR_NUMBER} is still open and awaiting maintainer approval (${PR_URL}).`,
  };
}

function readState(stateFile) {
  try {
    const raw = fs.readFileSync(stateFile, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      count: typeof parsed.count === 'number' ? parsed.count : 0,
      merged: Boolean(parsed.merged),
      lastCheckedAt: parsed.lastCheckedAt ?? null,
      lastStatus: parsed.lastStatus ?? null,
    };
  } catch {
    return { count: 0, merged: false, lastCheckedAt: null, lastStatus: null };
  }
}

function writeState(stateFile, state) {
  try {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(stateFile, JSON.stringify(state, null, 2) + '\n', 'utf8');
  } catch {
    // Non-fatal if .git directory is read-only.
  }
}

async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'air-writing-pr-check',
      },
    });
    if (!res.ok) {
      throw new Error(`GitHub API HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function runCheck(argv = process.argv.slice(2)) {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const stateFile = path.join(rootDir, '.git', 'air-writing-pr-check.json');
  const { every, force } = parseCheckArgs(argv);

  const current = readState(stateFile);
  const decision = shouldRunPrCheck(current, every, force);

  if (!decision.shouldCheck) {
    if (decision.reason === 'already-merged') {
      console.log(`[pr-check] PR #${PR_NUMBER} already merged (${PR_URL}).`);
      return;
    }
    const nextState = { ...current, count: decision.nextCount };
    writeState(stateFile, nextState);
    const mod = decision.nextCount % every;
    console.log(
      `[pr-check] Commit ${mod}/${every} — skipping is-a.dev PR #${PR_NUMBER} check (runs every ${every} commits).`
    );
    return;
  }

  console.log(`[pr-check] Checking ${PR_URL} ...`);
  try {
    const [prData, reviewsData] = await Promise.all([
      fetchJson(PR_API_URL),
      fetchJson(REVIEWS_API_URL),
    ]);
    const summary = summarizePrStatus(prData, reviewsData);
    console.log(`[pr-check] ${summary.message}`);
    writeState(stateFile, {
      count: decision.nextCount,
      merged: summary.merged,
      lastCheckedAt: new Date().toISOString(),
      lastStatus: summary.status,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.warn(`[pr-check] Could not reach GitHub API (${msg}); continuing commit.`);
    writeState(stateFile, {
      ...current,
      count: decision.nextCount,
      lastCheckedAt: new Date().toISOString(),
      lastStatus: 'unreachable',
    });
  }
}

const isCliEntry =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCliEntry) {
  await runCheck();
}
