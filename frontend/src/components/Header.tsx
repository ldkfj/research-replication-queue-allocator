import React from 'react';
import { EIP6963ProviderDetail } from '../types/wallet';
import { STUDIONET_CONFIG } from '../config/network';

interface HeaderProps {
  contractAddress: string | null;
  connectedProvider: EIP6963ProviderDetail | null;
  userAddress: string | null;
  onOpenConnectModal: () => void;
  onDisconnect: () => void;
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
}

export const Header: React.FC<HeaderProps> = ({
  contractAddress,
  connectedProvider,
  userAddress,
  onOpenConnectModal,
  onDisconnect,
  triggerRef,
}) => {
  return (
    <header className="header">
      <div className="header-container">
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ fontSize: '24px' }}>🔬</span>
          <div>
            <h1 className="header-title">
              Research Replication Queue Allocator
            </h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '2px' }}>
              <span className="badge badge-network">
                ● {STUDIONET_CONFIG.chainName} ({STUDIONET_CONFIG.chainId})
              </span>
              {contractAddress ? (
                <span
                  style={{
                    fontSize: '11px',
                    fontFamily: 'var(--font-mono)',
                    color: 'var(--text-secondary)',
                  }}
                  title={contractAddress}
                >
                  Contract: {contractAddress.slice(0, 6)}...{contractAddress.slice(-4)}
                </span>
              ) : (
                <span style={{ fontSize: '11px', color: 'var(--accent-amber)' }}>
                  ⚠️ Contract unconfigured
                </span>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {userAddress && connectedProvider ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: 'var(--bg-surface-elevated)',
                  padding: '6px 12px',
                  borderRadius: '6px',
                  border: '1px solid var(--border-color)',
                }}
              >
                {connectedProvider.info.icon ? (
                  <img
                    src={connectedProvider.info.icon}
                    alt=""
                    style={{ width: '16px', height: '16px', borderRadius: '2px' }}
                  />
                ) : (
                  <span>👛</span>
                )}
                <span style={{ fontSize: '12px', fontWeight: 600 }}>
                  {connectedProvider.info.name}
                </span>
                <span
                  style={{
                    fontSize: '12px',
                    fontFamily: 'var(--font-mono)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {userAddress.slice(0, 6)}...{userAddress.slice(-4)}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={onDisconnect}
                aria-label="Disconnect wallet"
              >
                Disconnect
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onOpenConnectModal}
              ref={triggerRef}
            >
              Connect Wallet
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
