import { createClient, chains } from 'genlayer-js';
import { EIP1193Provider } from '../types/wallet';
import { STUDIONET_CONFIG } from '../config/network';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getReadClient(): any {
  return createClient({
    chain: chains.studionet,
    endpoint: STUDIONET_CONFIG.rpcUrl,
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getWriteClient(provider: EIP1193Provider, userAddress: string): any {
  return createClient({
    chain: chains.studionet,
    endpoint: STUDIONET_CONFIG.rpcUrl,
    account: userAddress as `0x${string}`,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    provider: provider as any,
  });
}
