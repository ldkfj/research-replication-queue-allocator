import {
  Round,
  Submission,
  AllocationStatus,
  Provenance,
} from '../types/contract';
import {
  decodeRound,
  decodeSubmission,
  decodeAllocationStatus,
  decodeProvenance,
  decodeIntegerArray,
  validateSafeInteger,
} from './decoders';

export interface ReadClient {
  readContract: (params: {
    address: string;
    functionName: string;
    args: any[];
  }) => Promise<any>;
}

export async function getRoundCount(
  client: ReadClient,
  contractAddress: string
): Promise<number> {
  const res = await client.readContract({
    address: contractAddress,
    functionName: 'get_round_count',
    args: [],
  });
  return validateSafeInteger(res, 'get_round_count', 0);
}

export async function getRound(
  client: ReadClient,
  contractAddress: string,
  roundId: number
): Promise<Round> {
  const res = await client.readContract({
    address: contractAddress,
    functionName: 'get_round',
    args: [roundId],
  });
  return decodeRound(res);
}

export async function getSubmissionCount(
  client: ReadClient,
  contractAddress: string,
  roundId: number
): Promise<number> {
  const res = await client.readContract({
    address: contractAddress,
    functionName: 'get_submission_count',
    args: [roundId],
  });
  return validateSafeInteger(res, 'get_submission_count', 0);
}

export async function getSubmission(
  client: ReadClient,
  contractAddress: string,
  roundId: number,
  submissionId: number
): Promise<Submission> {
  const res = await client.readContract({
    address: contractAddress,
    functionName: 'get_submission',
    args: [roundId, submissionId],
  });
  return decodeSubmission(res);
}

export async function getRanking(
  client: ReadClient,
  contractAddress: string,
  roundId: number
): Promise<number[]> {
  const res = await client.readContract({
    address: contractAddress,
    functionName: 'get_ranking',
    args: [roundId],
  });
  return decodeIntegerArray(res, 'get_ranking');
}

export async function getRankingItem(
  client: ReadClient,
  contractAddress: string,
  roundId: number,
  rankIndex: number
): Promise<Submission> {
  const res = await client.readContract({
    address: contractAddress,
    functionName: 'get_ranking_item',
    args: [roundId, rankIndex],
  });
  return decodeSubmission(res);
}

export async function getWaitlist(
  client: ReadClient,
  contractAddress: string,
  roundId: number
): Promise<number[]> {
  const res = await client.readContract({
    address: contractAddress,
    functionName: 'get_waitlist',
    args: [roundId],
  });
  return decodeIntegerArray(res, 'get_waitlist');
}

export async function getWaitlistItem(
  client: ReadClient,
  contractAddress: string,
  roundId: number,
  waitlistIndex: number
): Promise<Submission> {
  const res = await client.readContract({
    address: contractAddress,
    functionName: 'get_waitlist_item',
    args: [roundId, waitlistIndex],
  });
  return decodeSubmission(res);
}

export async function getAllocationStatus(
  client: ReadClient,
  contractAddress: string,
  roundId: number,
  submissionId: number
): Promise<AllocationStatus> {
  const res = await client.readContract({
    address: contractAddress,
    functionName: 'get_allocation_status',
    args: [roundId, submissionId],
  });
  return decodeAllocationStatus(res);
}

export async function getProvenance(
  client: ReadClient,
  contractAddress: string,
  roundId: number,
  submissionId: number
): Promise<Provenance> {
  const res = await client.readContract({
    address: contractAddress,
    functionName: 'get_provenance',
    args: [roundId, submissionId],
  });
  return decodeProvenance(res);
}
