import {
  Round,
  RoundPhase,
  Submission,
  SubmissionStatus,
  AllocationStatus,
  Provenance,
  RationaleCode,
  EvidenceStatus,
} from '../types/contract';

export class ContractDecodeError extends Error {
  constructor(message: string) {
    super(`[ContractDecodeError] ${message}`);
    this.name = 'ContractDecodeError';
  }
}

export function validateSafeInteger(val: unknown, fieldName: string, min = 0, max?: number): number {
  if (typeof val !== 'number' || !Number.isSafeInteger(val)) {
    throw new ContractDecodeError(`Field '${fieldName}' must be a safe integer, got ${typeof val === 'number' ? val : typeof val}`);
  }
  if (val < min) {
    throw new ContractDecodeError(`Field '${fieldName}' must be >= ${min}, got ${val}`);
  }
  if (max !== undefined && val > max) {
    throw new ContractDecodeError(`Field '${fieldName}' must be <= ${max}, got ${val}`);
  }
  return val;
}

export function validateBoolean(val: unknown, fieldName: string): boolean {
  if (typeof val !== 'boolean') {
    throw new ContractDecodeError(`Field '${fieldName}' must be an explicit boolean, got ${typeof val}`);
  }
  return val;
}

export function validateAddress(val: unknown, fieldName: string): string {
  if (typeof val !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(val)) {
    throw new ContractDecodeError(`Field '${fieldName}' must be a 20-byte hex address, got ${String(val)}`);
  }
  return val.toLowerCase();
}

export function validateHash(val: unknown, fieldName: string): string {
  if (typeof val !== 'string' || !/^[0-9a-f]{64}$/.test(val)) {
    throw new ContractDecodeError(`Field '${fieldName}' must be a 64-char lowercase hex SHA-256 hash, got ${String(val)}`);
  }
  return val;
}

export function validateString(val: unknown, fieldName: string, minLen = 1, maxLen = 4096): string {
  if (typeof val !== 'string') {
    throw new ContractDecodeError(`Field '${fieldName}' must be a string, got ${typeof val}`);
  }
  if (val.length < minLen || val.length > maxLen) {
    throw new ContractDecodeError(`Field '${fieldName}' length must be between ${minLen} and ${maxLen}, got ${val.length}`);
  }
  return val;
}

export function validateRoundPhase(val: unknown): RoundPhase {
  const validPhases: RoundPhase[] = ['OPEN', 'LOCKED', 'SCORED', 'ALLOCATED', 'CLAIM', 'FINAL'];
  if (typeof val !== 'string' || !validPhases.includes(val as RoundPhase)) {
    throw new ContractDecodeError(`Invalid round phase: ${String(val)}`);
  }
  return val as RoundPhase;
}

export function validateSubmissionStatus(val: unknown): SubmissionStatus {
  const validStatuses: SubmissionStatus[] = [
    'SUBMITTED',
    'AWARDED',
    'WAITLISTED',
    'INELIGIBLE',
    'ACKNOWLEDGED',
    'REVOKED_EXPIRED',
    'AWARDED_REALLOCATION',
  ];
  if (typeof val !== 'string' || !validStatuses.includes(val as SubmissionStatus)) {
    throw new ContractDecodeError(`Invalid submission status: ${String(val)}`);
  }
  return val as SubmissionStatus;
}

export function validateRationaleCode(val: unknown): RationaleCode {
  const validCodes: RationaleCode[] = ['STRONG', 'MODERATE', 'WEAK', 'INSUFFICIENT_EVIDENCE'];
  if (typeof val !== 'string' || !validCodes.includes(val as RationaleCode)) {
    throw new ContractDecodeError(`Invalid rationale code: ${String(val)}`);
  }
  return val as RationaleCode;
}

export function validateEvidenceStatus(val: unknown): EvidenceStatus {
  if (val !== 'VERIFIED') {
    throw new ContractDecodeError(`Invalid evidence status: ${String(val)}, expected 'VERIFIED'`);
  }
  return 'VERIFIED';
}

function parseRawJsonIfNeeded(raw: unknown): Record<string, unknown> {
  if (raw === null || raw === undefined) {
    throw new ContractDecodeError('Raw payload is null or undefined');
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new ContractDecodeError('Parsed JSON is not an object');
      }
      return parsed as Record<string, unknown>;
    } catch (e: any) {
      if (e instanceof ContractDecodeError) throw e;
      throw new ContractDecodeError(`Malformed JSON payload: ${e?.message}`);
    }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  throw new ContractDecodeError(`Expected object or string JSON, got ${typeof raw}`);
}

export function decodeRound(raw: unknown): Round {
  const obj = parseRawJsonIfNeeded(raw);
  return {
    round_id: validateSafeInteger(obj.round_id, 'round_id', 0),
    creator: validateAddress(obj.creator, 'creator'),
    phase: validateRoundPhase(obj.phase),
    slot_budget: validateSafeInteger(obj.slot_budget, 'slot_budget', 1, 20),
    available_slots: validateSafeInteger(obj.available_slots, 'available_slots', 0, 20),
    awarded_slots: validateSafeInteger(obj.awarded_slots, 'awarded_slots', 0, 20),
    submission_deadline: validateSafeInteger(obj.submission_deadline, 'submission_deadline', 0),
    claim_duration: validateSafeInteger(obj.claim_duration, 'claim_duration', 3600, 2592000),
    cohort_cap: validateSafeInteger(obj.cohort_cap, 'cohort_cap', 2, 8),
    rubric_uri: validateString(obj.rubric_uri, 'rubric_uri', 1, 1024),
    rubric_hash: validateHash(obj.rubric_hash, 'rubric_hash'),
    submission_count: validateSafeInteger(obj.submission_count, 'submission_count', 0),
    scored_at: validateSafeInteger(obj.scored_at, 'scored_at', 0),
  };
}

export function decodeSubmission(raw: unknown): Submission {
  const obj = parseRawJsonIfNeeded(raw);
  return {
    round_id: validateSafeInteger(obj.round_id, 'round_id', 0),
    submission_id: validateSafeInteger(obj.submission_id, 'submission_id', 0),
    submitter: validateAddress(obj.submitter, 'submitter'),
    canonical_doi: validateString(obj.canonical_doi, 'canonical_doi', 1, 200),
    crossref_url: validateString(obj.crossref_url, 'crossref_url', 1, 500),
    proposal_text: validateString(obj.proposal_text, 'proposal_text', 80, 2000),
    requested_slots: validateSafeInteger(obj.requested_slots, 'requested_slots', 1, 20),
    awarded_slots: validateSafeInteger(obj.awarded_slots, 'awarded_slots', 0, 20),
    claim_expiry: validateSafeInteger(obj.claim_expiry, 'claim_expiry', 0),
    acknowledged: validateBoolean(obj.acknowledged, 'acknowledged'),
    revoked: validateBoolean(obj.revoked, 'revoked'),
    status: validateSubmissionStatus(obj.status),
    submitted_at: validateSafeInteger(obj.submitted_at, 'submitted_at', 0),
  };
}

export function decodeAllocationStatus(raw: unknown): AllocationStatus {
  const obj = parseRawJsonIfNeeded(raw);
  return {
    round_id: validateSafeInteger(obj.round_id, 'round_id', 0),
    submission_id: validateSafeInteger(obj.submission_id, 'submission_id', 0),
    submitter: validateAddress(obj.submitter, 'submitter'),
    requested_slots: validateSafeInteger(obj.requested_slots, 'requested_slots', 1, 20),
    awarded_slots: validateSafeInteger(obj.awarded_slots, 'awarded_slots', 0, 20),
    claim_expiry: validateSafeInteger(obj.claim_expiry, 'claim_expiry', 0),
    acknowledged: validateBoolean(obj.acknowledged, 'acknowledged'),
    revoked: validateBoolean(obj.revoked, 'revoked'),
    status: validateSubmissionStatus(obj.status),
  };
}

export function decodeProvenance(raw: unknown): Provenance {
  const obj = parseRawJsonIfNeeded(raw);
  const novelty = validateSafeInteger(obj.novelty, 'novelty', 0, 25);
  const impact = validateSafeInteger(obj.impact, 'impact', 0, 25);
  const uncertainty = validateSafeInteger(obj.uncertainty, 'uncertainty', 0, 25);
  const feasibility = validateSafeInteger(obj.feasibility, 'feasibility', 0, 25);
  const total_score = validateSafeInteger(obj.total_score, 'total_score', 0, 100);

  if (novelty + impact + uncertainty + feasibility !== total_score) {
    throw new ContractDecodeError(`Total score mismatch: sum(${novelty}+${impact}+${uncertainty}+${feasibility}) != ${total_score}`);
  }

  return {
    round_id: validateSafeInteger(obj.round_id, 'round_id', 0),
    submission_id: validateSafeInteger(obj.submission_id, 'submission_id', 0),
    rubric_uri: validateString(obj.rubric_uri, 'rubric_uri', 1, 1024),
    rubric_hash: validateHash(obj.rubric_hash, 'rubric_hash'),
    canonical_doi: validateString(obj.canonical_doi, 'canonical_doi', 1, 200),
    crossref_url: validateString(obj.crossref_url, 'crossref_url', 1, 500),
    evidence_status: validateEvidenceStatus(obj.evidence_status),
    scoring_timestamp: validateSafeInteger(obj.scoring_timestamp, 'scoring_timestamp', 0),
    novelty,
    impact,
    uncertainty,
    feasibility,
    total_score,
    eligible: validateBoolean(obj.eligible, 'eligible'),
    rationale_code: validateRationaleCode(obj.rationale_code),
    rationale_text: validateString(obj.rationale_text, 'rationale_text', 1, 300),
  };
}

export function decodeIntegerArray(raw: unknown, fieldName: string): number[] {
  let arr: unknown = raw;
  if (typeof raw === 'string') {
    try {
      arr = JSON.parse(raw);
    } catch (e: any) {
      throw new ContractDecodeError(`Failed to parse array '${fieldName}': ${e?.message}`);
    }
  }
  if (!Array.isArray(arr)) {
    throw new ContractDecodeError(`Field '${fieldName}' must be an array, got ${typeof arr}`);
  }
  return arr.map((item, idx) => validateSafeInteger(item, `${fieldName}[${idx}]`, 0));
}
