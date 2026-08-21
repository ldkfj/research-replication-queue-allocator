import { SupportedWalletRdns } from '../types/wallet';

export interface WalletMetadata {
  name: string;
  rdns: SupportedWalletRdns;
  iconName: string;
}

export const SUPPORTED_WALLETS: Record<SupportedWalletRdns, WalletMetadata> = {
  'io.metamask': {
    name: 'MetaMask',
    rdns: 'io.metamask',
    iconName: 'metamask',
  },
  'com.okex.wallet': {
    name: 'OKX Wallet',
    rdns: 'com.okex.wallet',
    iconName: 'okx',
  },
  'io.rabby': {
    name: 'Rabby',
    rdns: 'io.rabby',
    iconName: 'rabby',
  },
};

export function isSupportedWalletRdns(rdns: string | undefined | null): rdns is SupportedWalletRdns {
  if (!rdns) return false;
  return Object.prototype.hasOwnProperty.call(SUPPORTED_WALLETS, rdns);
}
