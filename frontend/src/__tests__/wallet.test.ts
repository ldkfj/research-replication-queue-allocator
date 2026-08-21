import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EIP6963Manager } from '../wallet/eip6963';
import { connectWallet, switchOrAddStudionet, validateAccountAddress } from '../wallet/connector';
import { EIP6963ProviderDetail, EIP1193Provider } from '../types/wallet';
import { STUDIONET_CONFIG } from '../config/network';

describe('EIP-6963 Wallet Gate & Connector', () => {
  let listeners: Record<string, EventListenerOrEventListenerObject[]> = {};

  beforeEach(() => {
    listeners = {};
    vi.restoreAllMocks();

    vi.spyOn(window, 'addEventListener').mockImplementation((event, handler) => {
      if (!listeners[event]) listeners[event] = [];
      listeners[event].push(handler);
    });

    vi.spyOn(window, 'removeEventListener').mockImplementation((event, handler) => {
      if (listeners[event]) {
        listeners[event] = listeners[event].filter((h) => h !== handler);
      }
    });

    vi.spyOn(window, 'dispatchEvent').mockImplementation((event) => {
      const handlers = listeners[event.type] || [];
      handlers.forEach((h) => {
        if (typeof h === 'function') {
          h(event);
        } else if (h && 'handleEvent' in h) {
          h.handleEvent(event);
        }
      });
      return true;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('registers eip6963:announceProvider listener before dispatching eip6963:requestProvider', () => {
    const manager = new EIP6963Manager();
    const addEventListenerSpy = vi.spyOn(window, 'addEventListener');
    const dispatchEventSpy = vi.spyOn(window, 'dispatchEvent');

    manager.init();

    expect(addEventListenerSpy).toHaveBeenCalledWith(
      'eip6963:announceProvider',
      expect.any(Function)
    );

    expect(dispatchEventSpy).toHaveBeenCalled();
    const dispatchedEvent = dispatchEventSpy.mock.calls[0][0];
    expect(dispatchedEvent.type).toBe('eip6963:requestProvider');
  });

  it('filters providers strictly by reverse-DNS allowlist (MetaMask, OKX, Rabby)', () => {
    const manager = new EIP6963Manager();
    const detected: EIP6963ProviderDetail[] = [];
    manager.subscribe((list) => {
      detected.length = 0;
      detected.push(...list);
    });

    manager.init();

    const createDetail = (rdns: string, uuid: string, name: string): EIP6963ProviderDetail => ({
      info: {
        uuid,
        name,
        icon: 'data:image/svg+xml;base64,mock',
        rdns,
      },
      provider: {
        request: vi.fn(),
      } as unknown as EIP1193Provider,
    });

    const metaMask = createDetail('io.metamask', 'uuid-1', 'MetaMask');
    const okx = createDetail('com.okex.wallet', 'uuid-2', 'OKX Wallet');
    const rabby = createDetail('io.rabby', 'uuid-3', 'Rabby');
    const unknown = createDetail('com.unauthorized.wallet', 'uuid-4', 'Unknown Wallet');

    [metaMask, okx, rabby, unknown].forEach((detail) => {
      window.dispatchEvent(
        new CustomEvent('eip6963:announceProvider', { detail })
      );
    });

    expect(detected.length).toBe(3);
    expect(detected.map((d) => d.info.rdns)).toEqual([
      'io.metamask',
      'com.okex.wallet',
      'io.rabby',
    ]);
  });

  it('deduplicates announced providers by UUID and provider object identity', () => {
    const manager = new EIP6963Manager();
    const detected: EIP6963ProviderDetail[] = [];
    manager.subscribe((list) => {
      detected.length = 0;
      detected.push(...list);
    });

    manager.init();

    const providerObj = { request: vi.fn() } as unknown as EIP1193Provider;
    const detail1: EIP6963ProviderDetail = {
      info: { uuid: 'same-uuid', name: 'MetaMask', icon: '', rdns: 'io.metamask' },
      provider: providerObj,
    };
    const detailDuplicateUUID: EIP6963ProviderDetail = {
      info: { uuid: 'same-uuid', name: 'MetaMask Duplicate', icon: '', rdns: 'io.metamask' },
      provider: { request: vi.fn() } as unknown as EIP1193Provider,
    };
    const detailDuplicateProvider: EIP6963ProviderDetail = {
      info: { uuid: 'different-uuid', name: 'MetaMask Again', icon: '', rdns: 'io.metamask' },
      provider: providerObj,
    };

    window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: detail1 }));
    window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: detailDuplicateUUID }));
    window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: detailDuplicateProvider }));

    expect(detected.length).toBe(1);
    expect(detected[0].info.name).toBe('MetaMask');
  });

  it('ensures zero RPC requests are made during discovery and provider listing', () => {
    const mockRequest = vi.fn();
    const provider: EIP1193Provider = {
      request: mockRequest,
    };

    const manager = new EIP6963Manager();
    manager.init();

    window.dispatchEvent(
      new CustomEvent('eip6963:announceProvider', {
        detail: {
          info: { uuid: 'u1', name: 'MetaMask', icon: '', rdns: 'io.metamask' },
          provider,
        },
      })
    );

    expect(mockRequest).not.toHaveBeenCalled();
  });

  it('validates account address format and rejects malformed addresses', () => {
    const valid = '0x1234567890123456789012345678901234567890';
    expect(validateAccountAddress(valid)).toBe(valid.toLowerCase());
    expect(() => validateAccountAddress('0xinvalid')).toThrow();
    expect(() => validateAccountAddress(null)).toThrow();
    expect(() => validateAccountAddress(123)).toThrow();
  });

  it('connects to exact provider object and switches to Studionet (0xf22f)', async () => {
    const mockAddress = '0x1234567890123456789012345678901234567890';
    const mockRequest = vi.fn().mockImplementation(async ({ method }) => {
      if (method === 'eth_requestAccounts') return [mockAddress];
      if (method === 'wallet_switchEthereumChain') return null;
      if (method === 'eth_chainId') return STUDIONET_CONFIG.chainIdHex;
      return null;
    });

    const provider: EIP1193Provider = { request: mockRequest };
    const res = await connectWallet(provider);

    expect(res.address).toBe(mockAddress.toLowerCase());
    expect(mockRequest).toHaveBeenCalledWith({ method: 'eth_requestAccounts' });
    expect(mockRequest).toHaveBeenCalledWith({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: STUDIONET_CONFIG.chainIdHex.toLowerCase() }],
    });
  });

  it('handles unknown chain error 4902 by adding chain and retrying switch once', async () => {
    let addChainCalled = false;
    let switchAttempts = 0;

    const mockRequest = vi.fn().mockImplementation(async ({ method }) => {
      if (method === 'wallet_switchEthereumChain') {
        switchAttempts++;
        if (switchAttempts === 1) {
          const err: any = new Error('Chain not added');
          err.code = 4902;
          throw err;
        }
        return null;
      }
      if (method === 'wallet_addEthereumChain') {
        addChainCalled = true;
        return null;
      }
      if (method === 'eth_chainId') {
        return STUDIONET_CONFIG.chainIdHex;
      }
      return null;
    });

    const provider: EIP1193Provider = { request: mockRequest };
    await switchOrAddStudionet(provider);

    expect(addChainCalled).toBe(true);
    expect(switchAttempts).toBe(2);
    expect(mockRequest).toHaveBeenCalledWith({
      method: 'wallet_addEthereumChain',
      params: [
        {
          chainId: STUDIONET_CONFIG.chainIdHex.toLowerCase(),
          chainName: STUDIONET_CONFIG.chainName,
          rpcUrls: [STUDIONET_CONFIG.rpcUrl],
          nativeCurrency: STUDIONET_CONFIG.nativeCurrency,
          blockExplorerUrls: [STUDIONET_CONFIG.explorerUrl],
        },
      ],
    });
  });
});
