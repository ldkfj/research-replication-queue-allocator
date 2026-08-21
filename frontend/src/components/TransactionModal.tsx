import React from 'react';
import { TransactionRecord } from '../types/transaction';
import { STUDIONET_CONFIG } from '../config/network';

interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  record: TransactionRecord;
  onReconcile: () => void;
  isReconciling: boolean;
}

export const TransactionModal: React.FC<TransactionModalProps> = ({
  isOpen,
  onClose,
  record,
  onReconcile,
  isReconciling,
}) => {
  if (!isOpen || record.step === 'idle') return null;

  const isTerminalSuccess = record.step === 'success';
  const isTerminalError =
    record.step === 'rejected' ||
    record.step === 'execution_error' ||
    record.step === 'timeout' ||
    record.step === 'readback_mismatch' ||
    record.step === 'undetermined' ||
    record.step === 'canceled';

  const canReconcile =
    Boolean(record.hash) &&
    (record.step === 'timeout' || record.step === 'readback_mismatch');

  const stepsOrder = [
    { key: 'awaiting_signature', label: '1. Signature' },
    { key: 'submitted', label: '2. Submitted' },
    { key: 'pending_consensus', label: '3. Consensus' },
    { key: 'finalized', label: '4. Finalized' },
    { key: 'verifying_readback', label: '5. Readback' },
    { key: 'success', label: '6. Confirmed' },
  ];

  const getStepStatusClass = (stepKey: string) => {
    if (record.step === 'success') return 'step-done';
    if (record.step === stepKey) return 'step-active';
    const activeIdx = stepsOrder.findIndex((s) => s.key === record.step);
    const thisIdx = stepsOrder.findIndex((s) => s.key === stepKey);
    if (activeIdx > thisIdx) return 'step-done';
    return 'step-pending';
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && (isTerminalSuccess || isTerminalError)) {
          onClose();
        }
      }}
    >
      <div
        className="modal-content"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tx-modal-title"
        style={{ maxWidth: '520px' }}
      >
        <div className="modal-header">
          <h2 id="tx-modal-title" className="modal-title">
            Transaction: {record.actionName || 'Action'}
          </h2>
          {(isTerminalSuccess || isTerminalError) && (
            <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close modal">
              ✕
            </button>
          )}
        </div>

        {/* Step Progress Indicators */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(6, 1fr)',
            gap: '4px',
            marginBottom: '20px',
            textAlign: 'center',
            fontSize: '11px',
          }}
        >
          {stepsOrder.map((s) => {
            const status = getStepStatusClass(s.key);
            let bg = 'var(--bg-surface-elevated)';
            let color = 'var(--text-secondary)';
            if (status === 'step-done') {
              bg = 'var(--signal-green)';
              color = '#ffffff';
            } else if (status === 'step-active') {
              bg = 'var(--accent-blue)';
              color = '#ffffff';
            }
            return (
              <div
                key={s.key}
                style={{
                  backgroundColor: bg,
                  color,
                  padding: '6px 2px',
                  borderRadius: '4px',
                  fontWeight: 600,
                }}
              >
                {s.label}
              </div>
            );
          })}
        </div>

        {/* Status Messages */}
        {record.step === 'awaiting_signature' && (
          <div className="alert alert-info" role="status">
            ⏳ Please confirm the transaction signature in your wallet...
          </div>
        )}

        {record.step === 'submitted' && (
          <div className="alert alert-info" role="status">
            📡 Transaction broadcasted to GenLayer Studionet. Awaiting validator pick-up...
          </div>
        )}

        {record.step === 'pending_consensus' && (
          <div className="alert alert-info" role="status">
            ⚖️ Validators are evaluating nondeterministic web &amp; LLM evidence to reach consensus...
          </div>
        )}

        {record.step === 'finalized' && (
          <div className="alert alert-info" role="status">
            ✅ Transaction reached FINALIZED state with explicit SUCCESS execution!
          </div>
        )}

        {record.step === 'verifying_readback' && (
          <div className="alert alert-info" role="status">
            🔍 Authoritative state readback in progress...
          </div>
        )}

        {record.step === 'success' && (
          <div className="alert alert-info" style={{ backgroundColor: 'var(--signal-green-bg)', borderColor: 'rgba(46, 160, 67, 0.4)', color: 'var(--signal-green)' }} role="status">
            🎉 <strong>Success!</strong> Transaction finalized and verified by authoritative contract readback.
          </div>
        )}

        {record.error && (
          <div className="alert alert-error" role="alert">
            <strong>{record.step.toUpperCase()}:</strong> {record.error}
          </div>
        )}

        {/* Hash Details */}
        {record.hash && (
          <div className="stat-box" style={{ marginTop: '12px', marginBottom: '16px' }}>
            <div className="stat-label">Transaction Hash</div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', wordBreak: 'break-all' }}>
              <a
                href={`${STUDIONET_CONFIG.explorerUrl}/tx/${record.hash}`}
                target="_blank"
                rel="noreferrer"
              >
                {record.hash}
              </a>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
          {canReconcile && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onReconcile}
              disabled={isReconciling}
            >
              {isReconciling ? 'Reconciling...' : '🔄 Reconcile On-Chain'}
            </button>
          )}

          {(isTerminalSuccess || isTerminalError) && (
            <button type="button" className="btn" onClick={onClose}>
              Dismiss
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
