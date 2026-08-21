import { describe, it, expect, vi, beforeEach } from 'vitest';
import { validateContractAddress } from '../config/env';
import {
  validateSafeInteger,
  validateBoolean,
  validateAddress,
  validateHash,
  validateString,
  validateRoundPhase,
  validateSubmissionStatus,
  validateRationaleCode,
  validateEvidenceStatus,
  decodeProvenance,
  decodeIntegerArray,
  ContractDecodeError,
} from '../client/decoders';
import {
  getRoundCount,
  getRound,
  getSubmissionCount,
  getSubmission,
  getRanking,
  getWaitlist,
} from '../client/contractReads';
import {
  createRound,
  submitProposal,
  lockRound,
  scoreRound,
  acknowledgeAllocation,
  reallocateExpired,
  finalizeRound,
} from '../client/contractWrites';

describe('Strict Type Decoders at Trust Boundary', () => {
  it('validates safe integers and throws on floats, negatives, or non-numbers', () => {
    expect(validateSafeInteger(5, 'test')).toBe(5);
    expect(validateSafeInteger(0, 'test')).toBe(0);
    expect(() => validateSafeInteger(-1, 'test', 0)).toThrow(ContractDecodeError);
    expect(() => validateSafeInteger(3.14, 'test')).toThrow(ContractDecodeError);
    expect(() => validateSafeInteger('5', 'test')).toThrow(ContractDecodeError);
    expect(() => validateSafeInteger(NaN, 'test')).toThrow(ContractDecodeError);
    expect(() => validateSafeInteger(Infinity, 'test')).toThrow(ContractDecodeError);
    expect(() => validateSafeInteger(25, 'test', 1, 20)).toThrow(ContractDecodeError);
  });

  it('validates booleans strictly and rejects truthy/falsy non-booleans', () => {
    expect(validateBoolean(true, 'test')).toBe(true);
    expect(validateBoolean(false, 'test')).toBe(false);
    expect(() => validateBoolean('true', 'test')).toThrow(ContractDecodeError);
    expect(() => validateBoolean('false', 'test')).toThrow(ContractDecodeError);
    expect(() => validateBoolean(0, 'test')).toThrow(ContractDecodeError);
    expect(() => validateBoolean(1, 'test')).toThrow(ContractDecodeError);
    expect(() => validateBoolean(null, 'test')).toThrow(ContractDecodeError);
  });

  it('validates 20-byte hex addresses and rejects invalid strings', () => {
    const valid = '0x1234567890123456789012345678901234567890';
    expect(validateAddress(valid, 'test')).toBe(valid.toLowerCase());
    expect(() => validateAddress('0x123', 'test')).toThrow(ContractDecodeError);
    expect(() => validateAddress('invalid-address', 'test')).toThrow(ContractDecodeError);
  });

  it('validates 64-character lowercase SHA-256 hashes', () => {
    const valid = 'a'.repeat(64);
    expect(validateHash(valid, 'test')).toBe(valid);
    expect(() => validateHash('A'.repeat(64), 'test')).toThrow(ContractDecodeError);
    expect(() => validateHash('a'.repeat(63), 'test')).toThrow(ContractDecodeError);
  });

  it('validates string boundaries and rejects non-strings', () => {
    expect(validateString('hello', 'test', 1, 10)).toBe('hello');
    expect(() => validateString('', 'test', 1, 10)).toThrow(ContractDecodeError);
    expect(() => validateString('a'.repeat(11), 'test', 1, 10)).toThrow(ContractDecodeError);
    expect(() => validateString(123, 'test')).toThrow(ContractDecodeError);
  });

  it('validates round phases and throws on unrecognized values', () => {
    expect(validateRoundPhase('OPEN')).toBe('OPEN');
    expect(validateRoundPhase('LOCKED')).toBe('LOCKED');
    expect(validateRoundPhase('ALLOCATED')).toBe('ALLOCATED');
    expect(validateRoundPhase('CLAIM')).toBe('CLAIM');
    expect(validateRoundPhase('FINAL')).toBe('FINAL');
    expect(() => validateRoundPhase('UNKNOWN')).toThrow(ContractDecodeError);
    expect(() => validateRoundPhase(123)).toThrow(ContractDecodeError);
  });

  it('validates submission statuses and throws on invalid status', () => {
    expect(validateSubmissionStatus('SUBMITTED')).toBe('SUBMITTED');
    expect(validateSubmissionStatus('AWARDED')).toBe('AWARDED');
    expect(validateSubmissionStatus('WAITLISTED')).toBe('WAITLISTED');
    expect(validateSubmissionStatus('INELIGIBLE')).toBe('INELIGIBLE');
    expect(validateSubmissionStatus('ACKNOWLEDGED')).toBe('ACKNOWLEDGED');
    expect(validateSubmissionStatus('REVOKED_EXPIRED')).toBe('REVOKED_EXPIRED');
    expect(validateSubmissionStatus('AWARDED_REALLOCATION')).toBe('AWARDED_REALLOCATION');
    expect(() => validateSubmissionStatus('PENDING')).toThrow(ContractDecodeError);
  });

  it('validates rationale codes and evidence status', () => {
    expect(validateRationaleCode('STRONG')).toBe('STRONG');
    expect(validateRationaleCode('MODERATE')).toBe('MODERATE');
    expect(validateRationaleCode('WEAK')).toBe('WEAK');
    expect(validateRationaleCode('INSUFFICIENT_EVIDENCE')).toBe('INSUFFICIENT_EVIDENCE');
    expect(() => validateRationaleCode('INVALID')).toThrow(ContractDecodeError);

    expect(validateEvidenceStatus('VERIFIED')).toBe('VERIFIED');
    expect(() => validateEvidenceStatus('UNVERIFIED')).toThrow(ContractDecodeError);
  });

  it('decodes integer arrays and throws on malformed elements', () => {
    expect(decodeIntegerArray([0, 1, 2], 'test')).toEqual([0, 1, 2]);
    expect(decodeIntegerArray('[0, 1, 2]', 'test')).toEqual([0, 1, 2]);
    expect(() => decodeIntegerArray('invalid-json', 'test')).toThrow(ContractDecodeError);
    expect(() => decodeIntegerArray(['not-a-number'], 'test')).toThrow(ContractDecodeError);
    expect(() => decodeIntegerArray(null, 'test')).toThrow(ContractDecodeError);
  });

  it('decodes provenance and asserts score summation invariant', () => {
    const validProv = {
      round_id: 0,
      submission_id: 0,
      rubric_uri: 'https://example.org/rubric.txt',
      rubric_hash: 'b'.repeat(64),
      canonical_doi: '10.1000/182',
      crossref_url: 'https://api.crossref.org/works/10.1000%2F182',
      evidence_status: 'VERIFIED',
      scoring_timestamp: 1700000000,
      novelty: 20,
      impact: 20,
      uncertainty: 20,
      feasibility: 20,
      total_score: 80,
      eligible: true,
      rationale_code: 'STRONG',
      rationale_text: 'Solid proposal.',
    };

    const decoded = decodeProvenance(validProv);
    expect(decoded.total_score).toBe(80);

    // Mismatched total score
    const invalidProv = { ...validProv, total_score: 99 };
    expect(() => decodeProvenance(invalidProv)).toThrow(ContractDecodeError);
  });
});

describe('Contract Address Validation', () => {
  it('accepts valid 20-byte non-zero hex addresses', () => {
    const valid = '0x1234567890123456789012345678901234567890';
    expect(validateContractAddress(valid)).toBe(valid.toLowerCase());
  });

  it('rejects empty, undefined, or non-hex addresses', () => {
    expect(validateContractAddress(undefined)).toBeNull();
    expect(validateContractAddress('')).toBeNull();
    expect(validateContractAddress('not-an-address')).toBeNull();
  });

  it('rejects the zero address', () => {
    expect(validateContractAddress('0x0000000000000000000000000000000000000000')).toBeNull();
  });
});

describe('Contract Reads and Writes Integration', () => {
  const contractAddress = '0x1234567890123456789012345678901234567890';
  let mockReadClient: any;
  let mockWriteClient: any;

  beforeEach(() => {
    mockReadClient = {
      readContract: vi.fn(),
    };
    mockWriteClient = {
      writeContract: vi.fn().mockResolvedValue('0xtxhash123'),
    };
  });

  it('reads round and submission counts and objects', async () => {
    mockReadClient.readContract
      .mockResolvedValueOnce(2) // get_round_count
      .mockResolvedValueOnce({
        round_id: 0,
        creator: '0x1111111111111111111111111111111111111111',
        phase: 'OPEN',
        slot_budget: 5,
        available_slots: 5,
        awarded_slots: 0,
        submission_deadline: 1700000000,
        claim_duration: 172800,
        cohort_cap: 4,
        rubric_uri: 'https://example.org/rubric.txt',
        rubric_hash: 'a'.repeat(64),
        submission_count: 1,
        scored_at: 0,
      }) // get_round
      .mockResolvedValueOnce(1) // get_submission_count
      .mockResolvedValueOnce({
        round_id: 0,
        submission_id: 0,
        submitter: '0x2222222222222222222222222222222222222222',
        canonical_doi: '10.1000/182',
        crossref_url: 'https://api.crossref.org/works/10.1000%2F182',
        proposal_text: 'Replication details description with valid length exceeding eighty chars.'.padEnd(100, '.'),
        requested_slots: 2,
        awarded_slots: 0,
        claim_expiry: 0,
        acknowledged: false,
        revoked: false,
        status: 'SUBMITTED',
        submitted_at: 1700000000,
      }); // get_submission

    const count = await getRoundCount(mockReadClient, contractAddress);
    expect(count).toBe(2);

    const round = await getRound(mockReadClient, contractAddress, 0);
    expect(round.round_id).toBe(0);
    expect(round.phase).toBe('OPEN');

    const subCount = await getSubmissionCount(mockReadClient, contractAddress, 0);
    expect(subCount).toBe(1);

    const sub = await getSubmission(mockReadClient, contractAddress, 0, 0);
    expect(sub.submission_id).toBe(0);
    expect(sub.canonical_doi).toBe('10.1000/182');
  });

  it('reads rankings and waitlists via exact contract view methods', async () => {
    mockReadClient.readContract
      .mockResolvedValueOnce([0, 1]) // get_ranking
      .mockResolvedValueOnce([1]); // get_waitlist

    const ranking = await getRanking(mockReadClient, contractAddress, 0);
    expect(ranking).toEqual([0, 1]);

    const waitlist = await getWaitlist(mockReadClient, contractAddress, 0);
    expect(waitlist).toEqual([1]);
  });

  it('executes writes with exact function names and parameters', async () => {
    await createRound(mockWriteClient, contractAddress, {
      rubricUri: 'https://example.org/rubric.txt',
      rubricHash: 'c'.repeat(64),
      slotBudget: 5,
      submissionDeadline: 1700000000,
      claimDuration: 172800,
      cohortCap: 4,
    });
    expect(mockWriteClient.writeContract).toHaveBeenCalledWith({
      address: contractAddress,
      functionName: 'create_round',
      args: ['https://example.org/rubric.txt', 'c'.repeat(64), 5, 1700000000, 172800, 4],
    });

    await submitProposal(mockWriteClient, contractAddress, {
      roundId: 0,
      rawDoi: '10.1000/182',
      proposalText: 'Detailed replication description.'.padEnd(100, '.'),
      requestedSlots: 2,
    });
    expect(mockWriteClient.writeContract).toHaveBeenCalledWith({
      address: contractAddress,
      functionName: 'submit_proposal',
      args: [0, '10.1000/182', 'Detailed replication description.'.padEnd(100, '.'), 2],
    });

    await lockRound(mockWriteClient, contractAddress, 0);
    expect(mockWriteClient.writeContract).toHaveBeenCalledWith({
      address: contractAddress,
      functionName: 'lock_round',
      args: [0],
    });

    await scoreRound(mockWriteClient, contractAddress, 0);
    expect(mockWriteClient.writeContract).toHaveBeenCalledWith({
      address: contractAddress,
      functionName: 'score_round',
      args: [0],
    });

    await acknowledgeAllocation(mockWriteClient, contractAddress, 0, 1);
    expect(mockWriteClient.writeContract).toHaveBeenCalledWith({
      address: contractAddress,
      functionName: 'acknowledge_allocation',
      args: [0, 1],
    });

    await reallocateExpired(mockWriteClient, contractAddress, 0, 1);
    expect(mockWriteClient.writeContract).toHaveBeenCalledWith({
      address: contractAddress,
      functionName: 'reallocate_expired',
      args: [0, 1],
    });

    await finalizeRound(mockWriteClient, contractAddress, 0);
    expect(mockWriteClient.writeContract).toHaveBeenCalledWith({
      address: contractAddress,
      functionName: 'finalize_round',
      args: [0],
    });
  });
});
