import React, { useState, useEffect, useRef } from 'react';
import { SubmitProposalParams } from '../client/contractWrites';

interface SubmitProposalModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (params: SubmitProposalParams) => void;
  roundId: number;
  maxSlots: number;
  isLoading: boolean;
}

export function normalizeDoiPreview(rawDoi: string): string {
  let doi = rawDoi.trim().toLowerCase();
  if (doi.startsWith('https://doi.org/')) {
    doi = doi.slice('https://doi.org/'.length);
  } else if (doi.startsWith('http://doi.org/')) {
    doi = doi.slice('http://doi.org/'.length);
  } else if (doi.startsWith('doi:')) {
    doi = doi.slice('doi:'.length);
  }
  while (doi.startsWith('/')) {
    doi = doi.slice(1);
  }
  return doi.trim();
}

export const SubmitProposalModal: React.FC<SubmitProposalModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  roundId,
  maxSlots,
  isLoading,
}) => {
  const [rawDoi, setRawDoi] = useState('');
  const [proposalText, setProposalText] = useState('');
  const [requestedSlots, setRequestedSlots] = useState(1);
  const [validationError, setValidationError] = useState<string | null>(null);

  const firstInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setRawDoi('');
      setProposalText('');
      setRequestedSlots(1);
      setValidationError(null);
      setTimeout(() => firstInputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const canonicalDoi = normalizeDoiPreview(rawDoi);
  const crossrefUrl = canonicalDoi ? `https://api.crossref.org/works/${encodeURIComponent(canonicalDoi)}` : '';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (!canonicalDoi || canonicalDoi.length > 200) {
      setValidationError('Invalid DOI. Must be 1–200 characters.');
      return;
    }

    if (/[\s?#]/.test(canonicalDoi)) {
      setValidationError('DOI contains forbidden characters (whitespace, ?, #).');
      return;
    }

    const cleanText = proposalText.trim();
    if (cleanText.length < 80 || cleanText.length > 2000) {
      setValidationError(`Proposal text must be between 80 and 2000 characters. Current length: ${cleanText.length}.`);
      return;
    }

    if (requestedSlots < 1 || requestedSlots > maxSlots) {
      setValidationError(`Requested slots must be between 1 and ${maxSlots}.`);
      return;
    }

    onSubmit({
      roundId,
      rawDoi: rawDoi.trim(),
      proposalText: cleanText,
      requestedSlots,
    });
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isLoading) {
          onClose();
        }
      }}
    >
      <div
        className="modal-content"
        role="dialog"
        aria-modal="true"
        aria-labelledby="submit-proposal-title"
      >
        <div className="modal-header">
          <h2 id="submit-proposal-title" className="modal-title">
            Submit Replication Proposal (Round #{roundId})
          </h2>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            disabled={isLoading}
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        {validationError && (
          <div className="alert alert-error" role="alert">
            {validationError}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="raw-doi">
              Paper DOI (or full DOI URL) *
            </label>
            <input
              id="raw-doi"
              type="text"
              className="form-input"
              placeholder="e.g. 10.1000/182 or https://doi.org/10.1000/182"
              value={rawDoi}
              onChange={(e) => setRawDoi(e.target.value)}
              ref={firstInputRef}
              required
              disabled={isLoading}
            />
            {canonicalDoi && (
              <div style={{ marginTop: '6px', fontSize: '12px', color: 'var(--text-secondary)' }}>
                <div>Canonical DOI: <code style={{ color: 'var(--accent-blue)' }}>{canonicalDoi}</code></div>
                <div>Crossref API URL: <code style={{ color: 'var(--text-muted)' }}>{crossrefUrl}</code></div>
              </div>
            )}
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="proposal-text">
              Proposal Details (80–2,000 characters) *
            </label>
            <textarea
              id="proposal-text"
              className="form-textarea"
              placeholder="Describe replication scope, methodology, key claims to test, and rationale..."
              value={proposalText}
              onChange={(e) => setProposalText(e.target.value)}
              required
              disabled={isLoading}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginTop: '4px' }}>
              <span style={{ color: proposalText.trim().length < 80 || proposalText.trim().length > 2000 ? 'var(--accent-amber)' : 'var(--signal-green)' }}>
                {proposalText.trim().length} / 2,000 characters (min 80)
              </span>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="requested-slots">
              Requested Symbolic Replication Slots (1–{maxSlots}) *
            </label>
            <input
              id="requested-slots"
              type="number"
              min={1}
              max={maxSlots}
              className="form-input"
              value={requestedSlots}
              onChange={(e) => setRequestedSlots(Number(e.target.value))}
              required
              disabled={isLoading}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
            <button type="button" className="btn" onClick={onClose} disabled={isLoading}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={isLoading}>
              {isLoading ? 'Submitting...' : 'Submit Proposal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
