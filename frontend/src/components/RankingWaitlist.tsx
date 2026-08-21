import React, { useState, useEffect } from 'react';
import { Round, Submission, Provenance } from '../types/contract';

interface RankingWaitlistProps {
  round: Round;
  submissions: Submission[];
  provenanceMap: Record<number, Provenance>;
  onViewProvenance: (provenance: Provenance) => void;
}

export const RankingWaitlist: React.FC<RankingWaitlistProps> = ({
  round,
  submissions,
  provenanceMap,
  onViewProvenance,
}) => {
  const [filter, setFilter] = useState<'ALL' | 'AWARDED' | 'WAITLISTED' | 'INELIGIBLE'>('ALL');
  const [now, setNow] = useState(Math.floor(Date.now() / 1000));

  // Live timer tick for claim expiry
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formatCountdown = (claimExpiry: number) => {
    const diff = claimExpiry - now;
    if (diff <= 0) return 'Claim Expired';
    const hours = Math.floor(diff / 3600);
    const mins = Math.floor((diff % 3600) / 60);
    const secs = diff % 60;
    return `${hours}h ${mins}m ${secs}s left`;
  };

  const filteredSubmissions = submissions.filter((s) => {
    if (filter === 'ALL') return true;
    if (filter === 'AWARDED') return s.status === 'AWARDED' || s.status === 'AWARDED_REALLOCATION' || s.status === 'ACKNOWLEDGED';
    if (filter === 'WAITLISTED') return s.status === 'WAITLISTED';
    if (filter === 'INELIGIBLE') return s.status === 'INELIGIBLE' || s.status === 'REVOKED_EXPIRED';
    return true;
  });

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h2 style={{ fontSize: '16px', fontWeight: 600, margin: 0 }}>
            Ranked Replication Submissions &amp; Waitlist
          </h2>
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
            Allocated Slots: {round.awarded_slots} / {round.slot_budget} (Budget) | Available: {round.available_slots}
          </div>
        </div>

        {/* Filters */}
        <div style={{ display: 'flex', gap: '6px' }}>
          {(['ALL', 'AWARDED', 'WAITLISTED', 'INELIGIBLE'] as const).map((f) => (
            <button
              key={f}
              type="button"
              className={`btn btn-sm ${filter === f ? 'btn-primary' : ''}`}
              onClick={() => setFilter(f)}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {filteredSubmissions.length === 0 ? (
        <div className="alert alert-info" style={{ textAlign: 'center', padding: '24px' }}>
          No proposals found matching the selected filter.
        </div>
      ) : (
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: '45px' }}>#</th>
                <th>Submitter</th>
                <th>DOI</th>
                <th style={{ textAlign: 'center' }}>Slots Req/Award</th>
                <th style={{ textAlign: 'center' }}>Score</th>
                <th style={{ textAlign: 'center' }}>Status</th>
                <th style={{ textAlign: 'center' }}>Acknowledged</th>
                <th style={{ textAlign: 'right' }}>Audit / Provenance</th>
              </tr>
            </thead>
            <tbody>
              {filteredSubmissions.map((s, idx) => {
                const prov = provenanceMap[s.submission_id];
                const hasActiveAward = s.awarded_slots > 0;
                const isClaimPending = hasActiveAward && !s.acknowledged && !s.revoked && s.claim_expiry > 0;

                return (
                  <tr key={s.submission_id}>
                    <td style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
                      {idx + 1}
                    </td>
                    <td>
                      <span
                        style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}
                        title={s.submitter}
                      >
                        {s.submitter.slice(0, 6)}...{s.submitter.slice(-4)}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 500, fontSize: '13px', color: 'var(--accent-blue)' }}>
                        {s.canonical_doi}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-secondary)', maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {s.proposal_text}
                      </div>
                    </td>
                    <td style={{ textAlign: 'center', fontWeight: 600 }}>
                      {s.requested_slots} / {s.awarded_slots}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      {prov ? (
                        <span style={{ fontWeight: 600, color: prov.eligible ? 'var(--signal-green)' : 'var(--accent-amber)' }}>
                          {prov.total_score} / 100
                        </span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>—</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <span className={`badge badge-phase badge-status-${s.status}`}>
                        {s.status}
                      </span>
                      {isClaimPending && (
                        <div style={{ fontSize: '10px', marginTop: '4px', color: 'var(--accent-amber)' }}>
                          ⏳ {formatCountdown(s.claim_expiry)}
                        </div>
                      )}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      {s.acknowledged ? (
                        <span style={{ color: 'var(--signal-green)', fontWeight: 600 }}>✓ Yes</span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>✗ No</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {prov ? (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onViewProvenance(prov)}
                        >
                          🔍 Audit Provenance
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled
                          title="Provenance available after scoring"
                        >
                          Pending Evaluation
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
