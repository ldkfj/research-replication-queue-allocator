import {
  getRoundCount,
  getRound,
  getSubmissionCount,
  getSubmission,
} from '../client/contractReads';
import { ReadbackPredicate } from '../types/transaction';

export function createRoundReadback(
  contractAddress: string,
  previousRoundCount: number
): ReadbackPredicate {
  return async (readClient: any) => {
    try {
      const currentCount = await getRoundCount(readClient, contractAddress);
      return currentCount > previousRoundCount;
    } catch {
      return false;
    }
  };
}

export function submitProposalReadback(
  contractAddress: string,
  roundId: number,
  previousSubCount: number
): ReadbackPredicate {
  return async (readClient: any) => {
    try {
      const count = await getSubmissionCount(readClient, contractAddress, roundId);
      return count > previousSubCount;
    } catch {
      return false;
    }
  };
}

export function lockRoundReadback(
  contractAddress: string,
  roundId: number
): ReadbackPredicate {
  return async (readClient: any) => {
    try {
      const round = await getRound(readClient, contractAddress, roundId);
      return round.phase === 'LOCKED';
    } catch {
      return false;
    }
  };
}

export function scoreRoundReadback(
  contractAddress: string,
  roundId: number
): ReadbackPredicate {
  return async (readClient: any) => {
    try {
      const round = await getRound(readClient, contractAddress, roundId);
      return round.phase === 'ALLOCATED' || round.phase === 'CLAIM' || round.phase === 'SCORED';
    } catch {
      return false;
    }
  };
}

export function acknowledgeAllocationReadback(
  contractAddress: string,
  roundId: number,
  submissionId: number
): ReadbackPredicate {
  return async (readClient: any) => {
    try {
      const sub = await getSubmission(readClient, contractAddress, roundId, submissionId);
      return sub.acknowledged === true && sub.status === 'ACKNOWLEDGED';
    } catch {
      return false;
    }
  };
}

export function reallocateExpiredReadback(
  contractAddress: string,
  roundId: number,
  submissionId: number
): ReadbackPredicate {
  return async (readClient: any) => {
    try {
      const sub = await getSubmission(readClient, contractAddress, roundId, submissionId);
      return sub.revoked === true && sub.status === 'REVOKED_EXPIRED';
    } catch {
      return false;
    }
  };
}

export function finalizeRoundReadback(
  contractAddress: string,
  roundId: number
): ReadbackPredicate {
  return async (readClient: any) => {
    try {
      const round = await getRound(readClient, contractAddress, roundId);
      return round.phase === 'FINAL';
    } catch {
      return false;
    }
  };
}
