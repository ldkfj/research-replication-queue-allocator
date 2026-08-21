export type RoundPhase = 'OPEN' | 'LOCKED' | 'SCORED' | 'ALLOCATED' | 'CLAIM' | 'FINAL';

export type SubmissionStatus =
  | 'SUBMITTED'
  | 'AWARDED'
  | 'WAITLISTED'
  | 'INELIGIBLE'
  | 'ACKNOWLEDGED'
  | 'REVOKED_EXPIRED'
  | 'AWARDED_REALLOCATION';

export type RationaleCode = 'STRONG' | 'MODERATE' | 'WEAK' | 'INSUFFICIENT_EVIDENCE';

export type EvidenceStatus = 'VERIFIED';

export interface Round {
  round_id: number;
  creator: string;
  phase: RoundPhase;
  slot_budget: number;
  available_slots: number;
  awarded_slots: number;
  submission_deadline: number;
  claim_duration: number;
  cohort_cap: number;
  rubric_uri: string;
  rubric_hash: string;
  submission_count: number;
  scored_at: number;
}

export interface Submission {
  round_id: number;
  submission_id: number;
  submitter: string;
  canonical_doi: string;
  crossref_url: string;
  proposal_text: string;
  requested_slots: number;
  awarded_slots: number;
  claim_expiry: number;
  acknowledged: boolean;
  revoked: boolean;
  status: SubmissionStatus;
  submitted_at: number;
}

export interface AllocationStatus {
  round_id: number;
  submission_id: number;
  submitter: string;
  requested_slots: number;
  awarded_slots: number;
  claim_expiry: number;
  acknowledged: boolean;
  revoked: boolean;
  status: SubmissionStatus;
}

export interface Provenance {
  round_id: number;
  submission_id: number;
  rubric_uri: string;
  rubric_hash: string;
  canonical_doi: string;
  crossref_url: string;
  evidence_status: EvidenceStatus;
  scoring_timestamp: number;
  novelty: number;
  impact: number;
  uncertainty: number;
  feasibility: number;
  total_score: number;
  eligible: boolean;
  rationale_code: RationaleCode;
  rationale_text: string;
}
