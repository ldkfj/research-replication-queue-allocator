import React, { useState } from 'react';
import { Round, Submission } from '../types/contract';

interface PhaseActionsProps {
  round: Round;
  submissions: Submission[];
  userAddress: string | null;
  onOpenSubmitModal: () => void;
  onLockRound: (roundId: number) => void;
  onScoreRound: (roundId: number) => void;
  onAcknowledgeAllocation: (roundId: number, submissionId: number) => void;
  onReallocateExpired: (roundId: number, submissionId: number) => void;
  onFinalizeRound: (roundId: number) => void;
  isLoading: boolean;
}

export const PhaseActions: React.FC<PhaseActionsProps> = ({
  round,
  submissions,
  userAddress,
  onOpenSubmitModal,
  onLockRound,
  onScoreRound,
  onAcknowledgeAllocation,
  onReallocateExpired,
  onFinalizeRound,
  isLoading,
}) => {
  const [selectedExpiredSubId, setSelectedExpiredSubId] = useState<number | null>(null);

  const now = Math.floor(Date.now() / 1000);
  const isDeadlinePassed = round.submission_deadline > 0 && now >= round.submission_deadline;
  const isCreator = Boolean(
    userAddress && round.creator && userAddress.toLowerCase() === round.creator.toLowerCase()
  );

  // Submissions belonging to connected user
  const userSubmissions = userAddress
    ? submissions.filter((s) => s.submitter.toLowerCase() === userAddress.toLowerCase())
    : [];

  const unacknowledgedUserAwards = userSubmissions.filter(
    (s) => s.awarded_slots > 0 && !s.acknowledged && !s.revoked && (s.claim_expiry === 0 || now < s.claim_expiry)
  );

  // Expired unacknowledged awards eligible for reallocation
  const expiredAwards = submissions.filter(
    (s) => s.awarded_slots > 0 && !s.acknowledged && !s.revoked && s.claim_expiry > 0 && now >= s.claim_expiry
  );

  const isAllocatedOrClaim = round.phase === 'ALLOCATED' || round.phase === 'CLAIM' || round.phase === 'SCORED';

  return (
    <div className="card" style={{ marginBottom: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
        <div>
          <h2 style={{ fontSize: '16px', fontWeight: 600, margin: 0 }}>
            Phase Control &amp; Actions
          </h2>
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
            Current Phase: <strong style={{ color: 'var(--text-primary)' }}>{round.phase}</strong>
          </div>
        </div>

        <div>
          {round.phase === 'OPEN' && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onOpenSubmitModal}
              disabled={isLoading || !userAddress || isDeadlinePassed || submissions.length >= round.cohort_cap}
              title={
                !userAddress
                  ? 'Connect wallet to submit proposal'
                  : isDeadlinePassed
                  ? 'Submission deadline has passed'
                  : submissions.length >= round.cohort_cap
                  ? 'Cohort cap reached'
                  : 'Submit replication proposal'
              }
            >
              ➕ Submit Proposal
            </button>
          )}
        </div>
      </div>

      {/* OPEN PHASE */}
      {round.phase === 'OPEN' && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}>
          <div style={{ flex: 1, minWidth: '240px', fontSize: '13px', color: 'var(--text-secondary)' }}>
            {isDeadlinePassed ? (
              <span style={{ color: 'var(--accent-amber)' }}>
                ⚠️ Submission deadline passed ({new Date(round.submission_deadline * 1000).toUTCString()}). The round creator can lock submissions.
              </span>
            ) : (
              <span>
                Submissions are open until {new Date(round.submission_deadline * 1000).toUTCString()}. ({submissions.length}/{round.cohort_cap} submitted)
              </span>
            )}
          </div>
          <button
            type="button"
            className="btn"
            onClick={() => onLockRound(round.round_id)}
            disabled={isLoading || !userAddress || !isCreator || !isDeadlinePassed || submissions.length < 2}
            title={
              !isCreator
                ? 'Only the round creator can lock submissions'
                : !isDeadlinePassed
                ? 'Cannot lock before deadline'
                : submissions.length < 2
                ? 'Need at least 2 submissions to lock'
                : 'Lock round and freeze cohort'
            }
          >
            🔒 Lock Submissions
          </button>
        </div>
      )}

      {/* LOCKED PHASE */}
      {round.phase === 'LOCKED' && (
        <div>
          <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '12px' }}>
            Submissions are locked ({submissions.length} proposals). Run intelligent consensus evaluation against the rubric.
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onScoreRound(round.round_id)}
            disabled={isLoading || !userAddress}
          >
            ⚖️ Run Intelligent Consensus Scoring
          </button>
        </div>
      )}

      {/* ALLOCATED / CLAIM / SCORED PHASE */}
      {isAllocatedOrClaim && (
        <div>
          <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
            Intelligent scoring complete. Ranked allocations are active. Awardees must acknowledge before their individual claim expiry window closes.
          </div>

          {/* User Acknowledgment Prompt */}
          {unacknowledgedUserAwards.length > 0 && (
            <div className="alert alert-warning" style={{ marginBottom: '16px' }}>
              <div>
                🎉 <strong>Award Action Required:</strong> You have {unacknowledgedUserAwards.length} awarded proposal(s) awaiting claim acknowledgment:
              </div>
              <div style={{ display: 'flex', gap: '10px', marginTop: '8px', flexWrap: 'wrap' }}>
                {unacknowledgedUserAwards.map((s) => (
                  <button
                    key={s.submission_id}
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => onAcknowledgeAllocation(round.round_id, s.submission_id)}
                    disabled={isLoading}
                  >
                    ✓ Acknowledge Award #{s.submission_id} ({s.canonical_doi})
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Reallocation Panel */}
          {expiredAwards.length > 0 && (
            <div className="card" style={{ padding: '12px', marginBottom: '16px', background: 'var(--bg-surface-elevated)' }}>
              <h3 style={{ fontSize: '13px', fontWeight: 600, marginBottom: '8px' }}>
                🔄 Expired Unacknowledged Claims Ready for Reallocation ({expiredAwards.length})
              </h3>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                <select
                  className="form-input"
                  style={{ width: 'auto', minWidth: '220px', padding: '6px 10px' }}
                  value={selectedExpiredSubId ?? expiredAwards[0]?.submission_id}
                  onChange={(e) => setSelectedExpiredSubId(Number(e.target.value))}
                  disabled={isLoading}
                >
                  {expiredAwards.map((s) => (
                    <option key={s.submission_id} value={s.submission_id}>
                      Submission #{s.submission_id} ({s.canonical_doi} - {s.awarded_slots} slots)
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    const targetId = selectedExpiredSubId ?? expiredAwards[0]?.submission_id;
                    if (targetId !== undefined) {
                      onReallocateExpired(round.round_id, targetId);
                    }
                  }}
                  disabled={isLoading || !userAddress}
                >
                  Reallocate Expired Slot
                </button>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onFinalizeRound(round.round_id)}
              disabled={isLoading || !userAddress || expiredAwards.length > 0}
              title={
                expiredAwards.length > 0
                  ? 'Expired awards must be reallocated before finalizing'
                  : 'Finalize round and close all allocation windows'
              }
            >
              🏁 Finalize Round
            </button>
          </div>
        </div>
      )}

      {/* FINAL PHASE */}
      {round.phase === 'FINAL' && (
        <div className="alert alert-info" style={{ backgroundColor: 'var(--signal-green-bg)', borderColor: 'rgba(46, 160, 67, 0.4)', color: 'var(--signal-green)' }}>
          ✓ This round is in final state. All awards and queue positions are complete.
        </div>
      )}
    </div>
  );
};
