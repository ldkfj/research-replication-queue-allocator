export const STUDIONET_CONFIG = {
  chainId: 61999,
  chainIdHex: '0xf22f',
  chainName: 'GenLayer Studionet',
  rpcUrl: import.meta.env.VITE_GENLAYER_RPC_URL || 'https://studio.genlayer.com/api',
  explorerUrl: import.meta.env.VITE_GENLAYER_EXPLORER_URL || 'https://explorer-studio.genlayer.com',
  nativeCurrency: {
    name: 'GEN',
    symbol: 'GEN',
    decimals: 18,
  },
} as const;
