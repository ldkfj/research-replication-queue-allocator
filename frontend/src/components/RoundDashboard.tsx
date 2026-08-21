import React from 'react';
import { Round, Submission, Provenance } from '../types/contract';
import { PhaseActions } from './PhaseActions';
import { RankingWaitlist } from './RankingWaitlist';

interface RoundDashboardProps {
  round: Round | null;
  roundCount: number;
  selectedRoundId: number;
  onSelectRoundId: (id: number) => void;
  onOpenCreateRoundModal: () => void;
  onOpenSubmitModal: () => void;
  submissions: Submission[];
  provenanceMap: Record<number, Provenance>;
  userAddress: string | null;
  onViewProvenance: (provenance: Provenance) => void;
  onLockRound: (roundId: number) => void;
  onScoreRound: (roundId: number) => void;
  onAcknowledgeAllocation: (roundId: number, submissionId: number) => void;
  onReallocateExpired: (roundId: number, submissionId: number) => void;
  onFinalizeRound: (roundId: number) => void;
  onRefresh: () => void;
  isLoading: boolean;
  contractError: string | null;
}

export const RoundDashboard: React.FC<RoundDashboardProps> = ({
  round,
  roundCount,
  selectedRoundId,
  onSelectRoundId,
  onOpenCreateRoundModal,
  onOpenSubmitModal,
  submissions,
  provenanceMap,
  userAddress,
  onViewProvenance,
  onLockRound,
  onScoreRound,
  onAcknowledgeAllocation,
  onReallocateExpired,
  onFinalizeRound,
  onRefresh,
  isLoading,
  contractError,
}) => {
  const roundOptions = Array.from({ length: roundCount }, (_, i) => i);

  const formatDate = (ts: number) => {
    if (!ts) return 'Not set';
    return new Date(ts * 1000).toLocaleString();
  };

  return (
    <div>
      {contractError && (
        <div className="alert alert-error" style={{ marginBottom: '20px' }} role="alert">
          <strong>On-Chain Error:</strong> {contractError}
        </div>
      )}

      {/* Top Bar / Round Selector */}
      <div
        className="card"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '20px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <label htmlFor="round-selector" style={{ fontWeight: 600, fontSize: '14px' }}>
            Active Round:
          </label>
          {roundCount > 0 ? (
            <select
              id="round-selector"
              className="form-input"
              style={{ width: '130px', padding: '6px 10px' }}
              value={selectedRoundId}
              onChange={(e) => onSelectRoundId(Number(e.target.value))}
              disabled={isLoading}
            >
              {roundOptions.map((id) => (
                <option key={id} value={id}>
                  Round #{id}
                </option>
              ))}
            </select>
          ) : (
            <span style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>
              No rounds created yet
            </span>
          )}

          <button
            type="button"
            className="btn btn-sm"
            onClick={onRefresh}
            disabled={isLoading}
            title="Refresh on-chain state"
          >
            {isLoading ? '⏳ Syncing...' : '🔄 Refresh'}
          </button>
        </div>

        <div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onOpenCreateRoundModal}
            disabled={isLoading || !userAddress}
            title={!userAddress ? 'Connect wallet to create a round' : 'Create a new replication allocation round'}
          >
            ➕ Create New Round
          </button>
        </div>
      </div>

      {!round ? (
        <div className="card" style={{ textAlign: 'center', padding: '40px 20px' }}>
          <h2 style={{ fontSize: '18px', fontWeight: 600, marginBottom: '8px' }}>
            No Round Selected
          </h2>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '20px', fontSize: '14px' }}>
            Create the first replication allocation round to start accepting proposals and scoring with intelligent consensus validators.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onOpenCreateRoundModal}
            disabled={isLoading || !userAddress}
          >
            Create Round #0
          </button>
        </div>
      ) : (
        <>
          {/* Round Summary Stats */}
          <div className="card" style={{ marginBottom: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <h2 style={{ fontSize: '18px', fontWeight: 600, margin: 0 }}>
                  Round #{round.round_id} Overview
                </h2>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  Creator: <code style={{ color: 'var(--text-primary)' }}>{round.creator}</code>
                </div>
              </div>

              <span className={`badge badge-phase badge-phase-${round.phase}`} style={{ fontSize: '13px', padding: '6px 12px' }}>
                Phase: {round.phase}
              </span>
            </div>

            <div className="grid-4" style={{ marginBottom: '16px' }}>
              <div className="stat-box">
                <div className="stat-label">Slot Allocation</div>
                <div className="stat-value">
                  {round.awarded_slots} / {round.slot_budget}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  {round.available_slots} available
                </div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Cohort Cap</div>
                <div className="stat-value">{round.submission_count} / {round.cohort_cap}</div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Submission Deadline</div>
                <div style={{ fontSize: '12px', fontWeight: 600 }}>
                  {formatDate(round.submission_deadline)}
                </div>
              </div>
              <div className="stat-box">
                <div className="stat-label">Claim Window Duration</div>
                <div style={{ fontSize: '12px', fontWeight: 600 }}>
                  {Math.floor(round.claim_duration / 3600)} hours
                </div>
              </div>
            </div>

            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', background: 'var(--bg-surface-elevated)', padding: '10px 12px', borderRadius: '4px' }}>
              <div>
                <strong>Rubric URI:</strong>{' '}
                <a href={round.rubric_uri} target="_blank" rel="noreferrer" style={{ wordBreak: 'break-all' }}>
                  {round.rubric_uri}
                </a>
              </div>
              <div style={{ marginTop: '4px', wordBreak: 'break-all', fontFamily: 'var(--font-mono)' }}>
                <strong>SHA-256:</strong> {round.rubric_hash}
              </div>
            </div>
          </div>

          {/* Contextual Phase Actions */}
          <PhaseActions
            round={round}
            submissions={submissions}
            userAddress={userAddress}
            onOpenSubmitModal={onOpenSubmitModal}
            onLockRound={onLockRound}
            onScoreRound={onScoreRound}
            onAcknowledgeAllocation={onAcknowledgeAllocation}
            onReallocateExpired={onReallocateExpired}
            onFinalizeRound={onFinalizeRound}
            isLoading={isLoading}
          />

          {/* Ranked Waitlist & Table */}
          <RankingWaitlist
            round={round}
            submissions={submissions}
            provenanceMap={provenanceMap}
            onViewProvenance={onViewProvenance}
          />
        </>
      )}
    </div>
  );
};
