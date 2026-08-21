export interface EIP6963ProviderInfo {
  uuid: string;
  name: string;
  icon: string;
  rdns: string;
}

export interface EIP1193Provider {
  request: (args: { method: string; params?: unknown[] | Record<string, unknown> }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
}

export interface EIP6963ProviderDetail {
  info: EIP6963ProviderInfo;
  provider: EIP1193Provider;
}

export interface EIP6963AnnounceProviderEvent extends CustomEvent {
  type: 'eip6963:announceProvider';
  detail: EIP6963ProviderDetail;
}

export type SupportedWalletRdns = 'io.metamask' | 'com.okex.wallet' | 'io.rabby';

export interface WalletState {
  isConnected: boolean;
  address: string | null;
  chainId: number | null;
  selectedProvider: EIP1193Provider | null;
  providerInfo: EIP6963ProviderInfo | null;
  error: string | null;
}
