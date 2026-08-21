export interface WriteClient {
  writeContract: (params: {
    address: string;
    functionName: string;
    args: any[];
  }) => Promise<string>;
}

export interface CreateRoundParams {
  rubricUri: string;
  rubricHash: string;
  slotBudget: number;
  submissionDeadline: number;
  claimDuration: number;
  cohortCap: number;
}

export interface SubmitProposalParams {
  roundId: number;
  rawDoi: string;
  proposalText: string;
  requestedSlots: number;
}

export async function createRound(
  client: WriteClient,
  contractAddress: string,
  params: CreateRoundParams
): Promise<string> {
  return client.writeContract({
    address: contractAddress,
    functionName: 'create_round',
    args: [
      params.rubricUri,
      params.rubricHash,
      params.slotBudget,
      params.submissionDeadline,
      params.claimDuration,
      params.cohortCap,
    ],
  });
}

export async function submitProposal(
  client: WriteClient,
  contractAddress: string,
  params: SubmitProposalParams
): Promise<string> {
  return client.writeContract({
    address: contractAddress,
    functionName: 'submit_proposal',
    args: [
      params.roundId,
      params.rawDoi,
      params.proposalText,
      params.requestedSlots,
    ],
  });
}

export async function lockRound(
  client: WriteClient,
  contractAddress: string,
  roundId: number
): Promise<string> {
  return client.writeContract({
    address: contractAddress,
    functionName: 'lock_round',
    args: [roundId],
  });
}

export async function scoreRound(
  client: WriteClient,
  contractAddress: string,
  roundId: number
): Promise<string> {
  return client.writeContract({
    address: contractAddress,
    functionName: 'score_round',
    args: [roundId],
  });
}

export async function acknowledgeAllocation(
  client: WriteClient,
  contractAddress: string,
  roundId: number,
  submissionId: number
): Promise<string> {
  return client.writeContract({
    address: contractAddress,
    functionName: 'acknowledge_allocation',
    args: [roundId, submissionId],
  });
}

export async function reallocateExpired(
  client: WriteClient,
  contractAddress: string,
  roundId: number,
  submissionId: number
): Promise<string> {
  return client.writeContract({
    address: contractAddress,
    functionName: 'reallocate_expired',
    args: [roundId, submissionId],
  });
}

export async function finalizeRound(
  client: WriteClient,
  contractAddress: string,
  roundId: number
): Promise<string> {
  return client.writeContract({
    address: contractAddress,
    functionName: 'finalize_round',
    args: [roundId],
  });
}
