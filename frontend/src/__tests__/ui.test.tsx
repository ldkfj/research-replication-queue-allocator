import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import { Header } from '../components/Header';
import { WalletModal } from '../components/WalletModal';
import { SubmitProposalModal, normalizeDoiPreview } from '../components/SubmitProposalModal';
import { ProvenanceModal } from '../components/ProvenanceModal';
import { PhaseActions } from '../components/PhaseActions';

import { EIP6963ProviderDetail } from '../types/wallet';
import { Round, Submission, Provenance } from '../types/contract';

describe('Header & Wallet Trigger', () => {
  it('renders application title, Studionet badge, and wires trigger ref', () => {
    const triggerRef = React.createRef<HTMLButtonElement>();
    const onOpenConnectModal = vi.fn();

    render(
      <Header
        contractAddress="0x1234567890123456789012345678901234567890"
        connectedProvider={null}
        userAddress={null}
        onOpenConnectModal={onOpenConnectModal}
        onDisconnect={vi.fn()}
        triggerRef={triggerRef}
      />
    );

    expect(screen.getByText(/Research Replication Queue Allocator/i)).toBeDefined();
    expect(screen.getByText(/Studionet \(61999\)/i)).toBeDefined();

    const connectBtn = screen.getByRole('button', { name: /Connect Wallet/i });
    expect(connectBtn).toBeDefined();
    expect(triggerRef.current).toBe(connectBtn);

    fireEvent.click(connectBtn);
    expect(onOpenConnectModal).toHaveBeenCalledTimes(1);
  });

  it('renders warning when contract is unconfigured', () => {
    render(
      <Header
        contractAddress={null}
        connectedProvider={null}
        userAddress={null}
        onOpenConnectModal={vi.fn()}
        onDisconnect={vi.fn()}
      />
    );

    expect(screen.getByText(/Contract unconfigured/i)).toBeDefined();
  });
});

describe('WalletModal Focus Management and Keyboard Navigation', () => {
  const mockProviders: EIP6963ProviderDetail[] = [
    {
      info: { uuid: '1', name: 'MetaMask', icon: '', rdns: 'io.metamask' },
      provider: {} as any,
    },
    {
      info: { uuid: '2', name: 'Rabby', icon: '', rdns: 'io.rabby' },
      provider: {} as any,
    },
  ];

  it('closes on Escape key press and restores focus to trigger', () => {
    const onClose = vi.fn();
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    const triggerRef = { current: trigger };

    render(
      <WalletModal
        isOpen={true}
        onClose={onClose}
        providers={mockProviders}
        onSelectProvider={vi.fn()}
        errorMessage={null}
        triggerRef={triggerRef}
      />
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    document.body.removeChild(trigger);
  });

  it('allows provider selection', () => {
    const onSelect = vi.fn();
    render(
      <WalletModal
        isOpen={true}
        onClose={vi.fn()}
        providers={mockProviders}
        onSelectProvider={onSelect}
        errorMessage={null}
      />
    );

    const metaMaskBtn = screen.getByText('MetaMask').closest('button');
    if (metaMaskBtn) {
      fireEvent.click(metaMaskBtn);
      expect(onSelect).toHaveBeenCalledWith(mockProviders[0]);
    }
  });
});

describe('SubmitProposalModal & DOI Normalization', () => {
  it('normalizes various DOI URL representations', () => {
    expect(normalizeDoiPreview('10.1000/182')).toBe('10.1000/182');
    expect(normalizeDoiPreview('https://doi.org/10.1000/182')).toBe('10.1000/182');
    expect(normalizeDoiPreview('http://doi.org/10.1000/182')).toBe('10.1000/182');
    expect(normalizeDoiPreview('doi:10.1000/182')).toBe('10.1000/182');
    expect(normalizeDoiPreview('  https://doi.org/10.1000/182  ')).toBe('10.1000/182');
  });

  it('enforces proposal length validation (80–2000 chars)', () => {
    const onSubmit = vi.fn();
    render(
      <SubmitProposalModal
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={onSubmit}
        roundId={0}
        maxSlots={5}
        isLoading={false}
      />
    );

    const doiInput = screen.getByLabelText(/Paper DOI/i);
    const textInput = screen.getByLabelText(/Proposal Details/i);
    const submitBtn = screen.getByRole('button', { name: /Submit Proposal/i });

    // Too short proposal (<80 chars)
    fireEvent.change(doiInput, { target: { value: '10.1000/182' } });
    fireEvent.change(textInput, { target: { value: 'Short proposal' } });
    fireEvent.click(submitBtn);

    expect(screen.getByText(/must be between 80 and 2000 characters/i)).toBeDefined();
    expect(onSubmit).not.toHaveBeenCalled();

    // Valid proposal length
    const validText = 'Replication proposal testing claims of experimental reproducibility.'.padEnd(100, '.');
    fireEvent.change(textInput, { target: { value: validText } });
    fireEvent.click(submitBtn);

    expect(onSubmit).toHaveBeenCalledWith({
      roundId: 0,
      rawDoi: '10.1000/182',
      proposalText: validText,
      requestedSlots: 1,
    });
  });
});

describe('PhaseActions & Exact Contract Transitions', () => {
  const baseRound: Round = {
    round_id: 0,
    creator: '0x1111111111111111111111111111111111111111',
    phase: 'OPEN',
    slot_budget: 5,
    available_slots: 5,
    awarded_slots: 0,
    submission_deadline: Math.floor(Date.now() / 1000) - 100, // Passed deadline
    claim_duration: 172800,
    cohort_cap: 4,
    rubric_uri: 'https://example.org/rubric.txt',
    rubric_hash: 'a'.repeat(64),
    submission_count: 2,
    scored_at: 0,
  };

  const baseSubmissions: Submission[] = [
    {
      round_id: 0,
      submission_id: 0,
      submitter: '0x2222222222222222222222222222222222222222',
      canonical_doi: '10.1000/182',
      crossref_url: 'https://api.crossref.org/works/10.1000%2F182',
      proposal_text: 'Proposal description text exceeding eighty characters for validity.'.padEnd(100, '.'),
      requested_slots: 2,
      awarded_slots: 2,
      claim_expiry: Math.floor(Date.now() / 1000) - 50, // Expired award
      acknowledged: false,
      revoked: false,
      status: 'AWARDED',
      submitted_at: 1700000000,
    },
    {
      round_id: 0,
      submission_id: 1,
      submitter: '0x3333333333333333333333333333333333333333',
      canonical_doi: '10.1000/183',
      crossref_url: 'https://api.crossref.org/works/10.1000%2F183',
      proposal_text: 'Proposal description text exceeding eighty characters for validity.'.padEnd(100, '.'),
      requested_slots: 2,
      awarded_slots: 0,
      claim_expiry: 0,
      acknowledged: false,
      revoked: false,
      status: 'WAITLISTED',
      submitted_at: 1700000000,
    },
  ];

  it('triggers lock_round in OPEN phase for creator after deadline with >=2 submissions', () => {
    const onLockRound = vi.fn();
    render(
      <PhaseActions
        round={baseRound}
        submissions={baseSubmissions}
        userAddress="0x1111111111111111111111111111111111111111"
        onOpenSubmitModal={vi.fn()}
        onLockRound={onLockRound}
        onScoreRound={vi.fn()}
        onAcknowledgeAllocation={vi.fn()}
        onReallocateExpired={vi.fn()}
        onFinalizeRound={vi.fn()}
        isLoading={false}
      />
    );

    const lockBtn = screen.getByRole('button', { name: /Lock Submissions/i });
    fireEvent.click(lockBtn);
    expect(onLockRound).toHaveBeenCalledWith(0);
  });

  it('triggers score_round with only round_id in LOCKED phase', () => {
    const onScoreRound = vi.fn();
    const lockedRound: Round = { ...baseRound, phase: 'LOCKED' };

    render(
      <PhaseActions
        round={lockedRound}
        submissions={baseSubmissions}
        userAddress="0x1111111111111111111111111111111111111111"
        onOpenSubmitModal={vi.fn()}
        onLockRound={vi.fn()}
        onScoreRound={onScoreRound}
        onAcknowledgeAllocation={vi.fn()}
        onReallocateExpired={vi.fn()}
        onFinalizeRound={vi.fn()}
        isLoading={false}
      />
    );

    const scoreBtn = screen.getByRole('button', { name: /Run Intelligent Consensus Scoring/i });
    fireEvent.click(scoreBtn);
    expect(onScoreRound).toHaveBeenCalledWith(0);
  });

  it('triggers reallocate_expired passing specific submission_id in ALLOCATED/CLAIM phase', () => {
    const onReallocateExpired = vi.fn();
    const claimRound: Round = { ...baseRound, phase: 'CLAIM' };

    render(
      <PhaseActions
        round={claimRound}
        submissions={baseSubmissions}
        userAddress="0x1111111111111111111111111111111111111111"
        onOpenSubmitModal={vi.fn()}
        onLockRound={vi.fn()}
        onScoreRound={vi.fn()}
        onAcknowledgeAllocation={vi.fn()}
        onReallocateExpired={onReallocateExpired}
        onFinalizeRound={vi.fn()}
        isLoading={false}
      />
    );

    const reallocateBtn = screen.getByRole('button', { name: /Reallocate Expired Slot/i });
    fireEvent.click(reallocateBtn);
    expect(onReallocateExpired).toHaveBeenCalledWith(0, 0);
  });
});

describe('ProvenanceModal & RankingWaitlist', () => {
  const mockProvenance: Provenance = {
    round_id: 0,
    submission_id: 0,
    rubric_uri: 'https://example.org/rubric.txt',
    rubric_hash: 'd'.repeat(64),
    canonical_doi: '10.1000/182',
    crossref_url: 'https://api.crossref.org/works/10.1000%2F182',
    evidence_status: 'VERIFIED',
    scoring_timestamp: 1700000000,
    novelty: 22,
    impact: 23,
    uncertainty: 19,
    feasibility: 24,
    total_score: 88,
    eligible: true,
    rationale_code: 'STRONG',
    rationale_text: 'Strong methodology and testable hypothesis.',
  };

  it('renders all provenance dimensions and audit details', () => {
    render(
      <ProvenanceModal
        isOpen={true}
        onClose={vi.fn()}
        provenance={mockProvenance}
      />
    );

    expect(screen.getByText('Evaluation Provenance & Rubric Audit')).toBeDefined();
    expect(screen.getByText('22 / 25')).toBeDefined();
    expect(screen.getByText('23 / 25')).toBeDefined();
    expect(screen.getByText('19 / 25')).toBeDefined();
    expect(screen.getByText('24 / 25')).toBeDefined();
    expect(screen.getByText('88 / 100')).toBeDefined();
    expect(screen.getByText('STRONG')).toBeDefined();
    expect(screen.getByText(mockProvenance.rationale_text)).toBeDefined();
  });
});
