import type { HandChannelId, Point } from './types';

export interface CandidateHand {
  index: number;
  anchor: Point;
}

const MAX_MATCH_DISTANCE = 0.28;

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Matches newly detected hands to stable tracking channels ('hand1', 'hand2')
 * using spatial proximity so two simultaneously active hands never cross-wire
 * when MediaPipe reorders its landmarks array between frames.
 */
export function matchHandsToChannels(
  candidates: readonly CandidateHand[],
  previousAnchors: Record<HandChannelId, Point | null>
): Record<HandChannelId, number | null> {
  const result: Record<HandChannelId, number | null> = {
    hand1: null,
    hand2: null,
  };

  if (candidates.length === 0) {
    return result;
  }

  const channels: readonly HandChannelId[] = ['hand1', 'hand2'];
  const usedCandidates = new Set<number>();

  // First pass: pair active previous channels with their nearest current candidate.
  const pairs: Array<{ channel: HandChannelId; candidateIdx: number; dist: number }> = [];
  for (const channel of channels) {
    const prev = previousAnchors[channel];
    if (!prev) continue;
    for (const candidate of candidates) {
      const dist = distance(prev, candidate.anchor);
      if (dist <= MAX_MATCH_DISTANCE) {
        pairs.push({ channel, candidateIdx: candidate.index, dist });
      }
    }
  }

  pairs.sort((a, b) => a.dist - b.dist);

  for (const pair of pairs) {
    if (result[pair.channel] !== null || usedCandidates.has(pair.candidateIdx)) {
      continue;
    }
    result[pair.channel] = pair.candidateIdx;
    usedCandidates.add(pair.candidateIdx);
  }

  // Second pass: assign remaining newly appeared hands to free channels deterministically (left-to-right).
  const remaining = candidates
    .filter((c) => !usedCandidates.has(c.index))
    .sort((a, b) => a.anchor.x - b.anchor.x);

  for (const candidate of remaining) {
    if (result.hand1 === null) {
      result.hand1 = candidate.index;
    } else if (result.hand2 === null) {
      result.hand2 = candidate.index;
    }
  }

  return result;
}
