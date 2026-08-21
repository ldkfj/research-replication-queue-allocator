import React, { useState, useEffect, useRef } from 'react';
import { CreateRoundParams } from '../client/contractWrites';

interface CreateRoundModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (params: CreateRoundParams) => void;
  isLoading: boolean;
}

export const CreateRoundModal: React.FC<CreateRoundModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  isLoading,
}) => {
  const [rubricUri, setRubricUri] = useState('https://example.org/rubric-v1.txt');
  const [rubricHash, setRubricHash] = useState('');
  const [slotBudget, setSlotBudget] = useState(5);
  const [deadlineDate, setDeadlineDate] = useState('');
  const [claimDurationHours, setClaimDurationHours] = useState(48); // 48 hours = 172800 s
  const [cohortCap, setCohortCap] = useState(4);
  const [validationError, setValidationError] = useState<string | null>(null);

  const modalRef = useRef<HTMLDivElement>(null);
  const firstInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      // Default deadline: 24 hours from now
      const d = new Date(Date.now() + 24 * 3600 * 1000);
      setDeadlineDate(d.toISOString().slice(0, 16));
      setTimeout(() => firstInputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const cleanUri = rubricUri.trim();
    if (!cleanUri) {
      setValidationError('Rubric URI cannot be empty.');
      return;
    }

    const cleanHash = rubricHash.trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(cleanHash)) {
      setValidationError('Rubric hash must be a 64-character lowercase hex SHA-256 string.');
      return;
    }

    if (slotBudget < 1 || slotBudget > 20) {
      setValidationError('Slot budget must be between 1 and 20.');
      return;
    }

    const deadlineTs = Math.floor(new Date(deadlineDate).getTime() / 1000);
    const nowTs = Math.floor(Date.now() / 1000);
    if (Number.isNaN(deadlineTs) || deadlineTs <= nowTs) {
      setValidationError('Submission deadline must be strictly in the future.');
      return;
    }

    const claimSec = claimDurationHours * 3600;
    if (claimSec < 3600 || claimSec > 2592000) {
      setValidationError('Claim duration must be between 1 hour and 30 days.');
      return;
    }

    if (cohortCap < 2 || cohortCap > 8) {
      setValidationError('Cohort cap must be between 2 and 8.');
      return;
    }

    onSubmit({
      rubricUri: cleanUri,
      rubricHash: cleanHash,
      slotBudget,
      submissionDeadline: deadlineTs,
      claimDuration: claimSec,
      cohortCap,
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
        aria-labelledby="create-round-title"
        ref={modalRef}
      >
        <div className="modal-header">
          <h2 id="create-round-title" className="modal-title">
            Create Replication Round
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
            <label className="form-label" htmlFor="rubric-uri">
              Rubric URI *
            </label>
            <input
              id="rubric-uri"
              type="url"
              className="form-input"
              value={rubricUri}
              onChange={(e) => setRubricUri(e.target.value)}
              ref={firstInputRef}
              required
              disabled={isLoading}
            />
            <p className="form-hint">Public text URL defining evaluation criteria</p>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="rubric-hash">
              Rubric SHA-256 Hash (64-hex lowercase) *
            </label>
            <input
              id="rubric-hash"
              type="text"
              className="form-input"
              placeholder="e.g. 5d41402abc4b2a76b9719d911017c592..."
              value={rubricHash}
              onChange={(e) => setRubricHash(e.target.value)}
              pattern="^[0-9a-fA-F]{64}$"
              required
              disabled={isLoading}
            />
            <p className="form-hint">Hash of the raw rubric content to freeze evidence integrity</p>
          </div>

          <div className="grid-2">
            <div className="form-group">
              <label className="form-label" htmlFor="slot-budget">
                Slot Budget (1–20) *
              </label>
              <input
                id="slot-budget"
                type="number"
                min={1}
                max={20}
                className="form-input"
                value={slotBudget}
                onChange={(e) => setSlotBudget(Number(e.target.value))}
                required
                disabled={isLoading}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="cohort-cap">
                Cohort Cap (2–8) *
              </label>
              <input
                id="cohort-cap"
                type="number"
                min={2}
                max={8}
                className="form-input"
                value={cohortCap}
                onChange={(e) => setCohortCap(Number(e.target.value))}
                required
                disabled={isLoading}
              />
            </div>
          </div>

          <div className="grid-2">
            <div className="form-group">
              <label className="form-label" htmlFor="submission-deadline">
                Submission Deadline *
              </label>
              <input
                id="submission-deadline"
                type="datetime-local"
                className="form-input"
                value={deadlineDate}
                onChange={(e) => setDeadlineDate(e.target.value)}
                required
                disabled={isLoading}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="claim-duration">
                Claim Duration (Hours, 1–720) *
              </label>
              <input
                id="claim-duration"
                type="number"
                min={1}
                max={720}
                className="form-input"
                value={claimDurationHours}
                onChange={(e) => setClaimDurationHours(Number(e.target.value))}
                required
                disabled={isLoading}
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
            <button type="button" className="btn" onClick={onClose} disabled={isLoading}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={isLoading}>
              {isLoading ? 'Submitting...' : 'Create Round'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
