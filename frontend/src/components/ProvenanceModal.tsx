import React from 'react';
import { Provenance } from '../types/contract';

interface ProvenanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  provenance: Provenance | null;
}

export const ProvenanceModal: React.FC<ProvenanceModalProps> = ({
  isOpen,
  onClose,
  provenance,
}) => {
  if (!isOpen || !provenance) return null;

  const formatDate = (ts: number) => {
    if (!ts) return 'N/A';
    return new Date(ts * 1000).toUTCString();
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="modal-content"
        role="dialog"
        aria-modal="true"
        aria-labelledby="provenance-title"
        style={{ maxWidth: '640px' }}
      >
        <div className="modal-header">
          <h2 id="provenance-title" className="modal-title">
            Evaluation Provenance &amp; Rubric Audit
          </h2>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        <div style={{ marginBottom: '16px' }}>
          <div className="stat-box" style={{ marginBottom: '12px' }}>
            <div className="stat-label">Paper DOI</div>
            <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--accent-blue)' }}>
              {provenance.canonical_doi}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '4px', wordBreak: 'break-all' }}>
              Crossref: <a href={provenance.crossref_url} target="_blank" rel="noreferrer">{provenance.crossref_url}</a>
            </div>
          </div>

          <div className="grid-2" style={{ marginBottom: '12px' }}>
            <div className="stat-box">
              <div className="stat-label">Evidence Status</div>
              <div style={{ color: 'var(--signal-green)', fontWeight: 600 }}>
                ✓ {provenance.evidence_status}
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Scored At (UTC)</div>
              <div style={{ fontSize: '12px', fontWeight: 500 }}>
                {formatDate(provenance.scoring_timestamp)}
              </div>
            </div>
          </div>

          <div className="card" style={{ marginBottom: '12px', padding: '12px' }}>
            <h3 style={{ fontSize: '13px', fontWeight: 600, marginBottom: '8px' }}>
              Rubric Integrity Hash
            </h3>
            <div style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', wordBreak: 'break-all', color: 'var(--text-secondary)' }}>
              URI: {provenance.rubric_uri}<br />
              SHA-256: {provenance.rubric_hash}
            </div>
          </div>

          <h3 style={{ fontSize: '14px', fontWeight: 600, margin: '16px 0 8px 0' }}>
            Multi-Dimensional Rubric Scores
          </h3>
          <div className="grid-2" style={{ gap: '8px', marginBottom: '12px' }}>
            <div className="stat-box">
              <div className="stat-label">Novelty (0–25)</div>
              <div className="stat-value">{provenance.novelty} / 25</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Impact (0–25)</div>
              <div className="stat-value">{provenance.impact} / 25</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Uncertainty (0–25)</div>
              <div className="stat-value">{provenance.uncertainty} / 25</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Feasibility (0–25)</div>
              <div className="stat-value">{provenance.feasibility} / 25</div>
            </div>
          </div>

          <div className="stat-box" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div>
              <div className="stat-label">Total Score (0–100)</div>
              <div className="stat-value" style={{ color: 'var(--accent-blue)' }}>
                {provenance.total_score} / 100
              </div>
            </div>
            <div>
              <span className={`badge badge-phase badge-status-${provenance.eligible ? 'AWARDED' : 'INELIGIBLE'}`} style={{ marginRight: '8px' }}>
                {provenance.eligible ? 'ELIGIBLE' : 'INELIGIBLE'}
              </span>
              <span className="badge" style={{ backgroundColor: 'var(--bg-surface-elevated)' }}>
                {provenance.rationale_code}
              </span>
            </div>
          </div>

          <div className="card" style={{ padding: '12px' }}>
            <h3 style={{ fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
              Consensus Rationale
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-primary)', whiteSpace: 'pre-wrap' }}>
              {provenance.rationale_text || 'No additional rationale provided.'}
            </p>
          </div>
        </div>

        <div style={{ textAlign: 'right' }}>
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
