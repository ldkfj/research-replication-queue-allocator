import React, { useEffect, useRef } from 'react';
import { EIP6963ProviderDetail } from '../types/wallet';

interface WalletModalProps {
  isOpen: boolean;
  onClose: () => void;
  providers: EIP6963ProviderDetail[];
  onSelectProvider: (providerDetail: EIP6963ProviderDetail) => void;
  errorMessage: string | null;
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
}

export const WalletModal: React.FC<WalletModalProps> = ({
  isOpen,
  onClose,
  providers,
  onSelectProvider,
  errorMessage,
  triggerRef,
}) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const firstButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    // Make main elements inert / aria-hidden while modal is open
    const mainEl = document.querySelector('main');
    const headerEl = document.querySelector('header');
    if (mainEl) mainEl.setAttribute('aria-hidden', 'true');
    if (headerEl) headerEl.setAttribute('aria-hidden', 'true');

    // Focus first interactive element
    const timer = setTimeout(() => {
      if (firstButtonRef.current) {
        firstButtonRef.current.focus();
      } else if (modalRef.current) {
        modalRef.current.focus();
      }
    }, 50);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab' && modalRef.current) {
        const focusableElements = modalRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusableElements.length === 0) return;

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === firstElement) {
            e.preventDefault();
            lastElement?.focus();
          }
        } else {
          if (document.activeElement === lastElement) {
            e.preventDefault();
            firstElement?.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);

      if (mainEl) mainEl.removeAttribute('aria-hidden');
      if (headerEl) headerEl.removeAttribute('aria-hidden');

      // Restore focus to trigger
      if (triggerRef && triggerRef.current) {
        triggerRef.current.focus();
      }
    };
  }, [isOpen, onClose, triggerRef]);

  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      data-testid="wallet-modal-backdrop"
    >
      <div
        className="modal-content"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wallet-modal-title"
        ref={modalRef}
        tabIndex={-1}
      >
        <div className="modal-header">
          <h2 id="wallet-modal-title" className="modal-title">
            Connect Wallet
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

        {errorMessage && (
          <div className="alert alert-error" role="alert">
            {errorMessage}
          </div>
        )}

        <p style={{ color: 'var(--text-secondary)', marginBottom: '16px', fontSize: '13px' }}>
          Select a supported EIP-6963 wallet provider to interact with GenLayer Studionet:
        </p>

        {providers.length > 0 ? (
          <div className="wallet-list" role="list">
            {providers.map((p, idx) => (
              <button
                key={p.info.uuid || `${p.info.rdns}-${idx}`}
                type="button"
                className="wallet-option"
                onClick={() => onSelectProvider(p)}
                ref={idx === 0 ? firstButtonRef : undefined}
                role="listitem"
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  {p.info.icon ? (
                    <img
                      src={p.info.icon}
                      alt={`${p.info.name} icon`}
                      style={{ width: '24px', height: '24px', borderRadius: '4px' }}
                    />
                  ) : (
                    <span>👛</span>
                  )}
                  <span>{p.info.name}</span>
                </span>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                  {p.info.rdns}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="alert alert-warning" role="status">
            No supported EIP-6963 wallets detected. Please install or enable MetaMask, OKX Wallet, or Rabby.
          </div>
        )}

        <div style={{ marginTop: '20px', textAlign: 'right' }}>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
