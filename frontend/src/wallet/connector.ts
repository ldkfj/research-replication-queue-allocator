import { EIP1193Provider } from '../types/wallet';
import { STUDIONET_CONFIG } from '../config/network';

export interface WalletConnectionResult {
  address: string;
}

export function validateAccountAddress(addr: unknown): string {
  if (typeof addr !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(addr)) {
    throw new Error(`Invalid Ethereum address returned by provider: ${String(addr)}`);
  }
  return addr.toLowerCase();
}

export function normalizeChainId(chainId: unknown): string {
  if (typeof chainId === 'number') {
    return '0x' + chainId.toString(16).toLowerCase();
  }
  if (typeof chainId === 'string') {
    return chainId.toLowerCase();
  }
  return '';
}

export async function switchOrAddStudionet(provider: EIP1193Provider): Promise<void> {
  const targetChainIdHex = STUDIONET_CONFIG.chainIdHex.toLowerCase();

  try {
    await provider.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: targetChainIdHex }],
    });
  } catch (switchError: any) {
    // Error code 4902 indicates chain is not added to wallet
    const code = switchError?.code;
    const msg = String(switchError?.message || '');
    if (code === 4902 || msg.includes('4902') || msg.includes('Unrecognized chain') || msg.includes('not added')) {
      await provider.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: targetChainIdHex,
            chainName: STUDIONET_CONFIG.chainName,
            rpcUrls: [STUDIONET_CONFIG.rpcUrl],
            nativeCurrency: STUDIONET_CONFIG.nativeCurrency,
            blockExplorerUrls: [STUDIONET_CONFIG.explorerUrl],
          },
        ],
      });

      // Retry switch once after adding
      await provider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: targetChainIdHex }],
      });
    } else {
      throw switchError;
    }
  }

  // Verify final chainId
  const finalChainIdRaw = await provider.request({ method: 'eth_chainId' });
  const finalChainId = normalizeChainId(finalChainIdRaw);
  if (finalChainId !== targetChainIdHex && finalChainId !== '0xf22f') {
    throw new Error(`Failed to switch to GenLayer Studionet (expected ${targetChainIdHex}, got ${finalChainId})`);
  }
}

export async function connectWallet(provider: EIP1193Provider): Promise<WalletConnectionResult> {
  const accounts = (await provider.request({
    method: 'eth_requestAccounts',
  })) as string[];

  if (!accounts || !Array.isArray(accounts) || accounts.length === 0) {
    throw new Error('No accounts authorized or returned by wallet provider.');
  }

  const address = validateAccountAddress(accounts[0]);
  await switchOrAddStudionet(provider);

  return { address };
}
