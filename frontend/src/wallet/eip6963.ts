import { EIP6963AnnounceProviderEvent, EIP6963ProviderDetail } from '../types/wallet';
import { isSupportedWalletRdns } from './constants';

export class EIP6963Manager {
  private providers = new Map<string, EIP6963ProviderDetail>();
  private listeners = new Set<(providers: EIP6963ProviderDetail[]) => void>();
  private handler: ((event: Event) => void) | null = null;

  public init(): () => void {
    if (typeof window === 'undefined') {
      return () => {};
    }

    this.handler = (event: Event) => {
      const customEvent = event as EIP6963AnnounceProviderEvent;
      if (!customEvent.detail || !customEvent.detail.info || !customEvent.detail.provider) {
        return;
      }

      const { info, provider } = customEvent.detail;
      if (typeof provider.request !== 'function') {
        return;
      }

      if (!isSupportedWalletRdns(info.rdns)) {
        return;
      }

      if (!info.uuid || typeof info.uuid !== 'string') {
        return;
      }

      // Preserve the first announcement and reject duplicate UUIDs or provider objects.
      for (const existing of this.providers.values()) {
        if (existing.info.uuid === info.uuid || existing.provider === provider) {
          return;
        }
      }

      this.providers.set(`${info.rdns}:${info.uuid}`, { info, provider });
      this.notify();
    };

    // Register announce listener before dispatching request
    window.addEventListener('eip6963:announceProvider', this.handler);
    window.dispatchEvent(new Event('eip6963:requestProvider'));

    return () => {
      if (this.handler) {
        window.removeEventListener('eip6963:announceProvider', this.handler);
        this.handler = null;
      }
      this.providers.clear();
      this.listeners.clear();
    };
  }

  public subscribe(callback: (providers: EIP6963ProviderDetail[]) => void): () => void {
    this.listeners.add(callback);
    callback(this.getProviders());
    return () => {
      this.listeners.delete(callback);
    };
  }

  public getProviders(): EIP6963ProviderDetail[] {
    return Array.from(this.providers.values());
  }

  private notify(): void {
    const list = this.getProviders();
    for (const listener of this.listeners) {
      listener(list);
    }
  }
}
