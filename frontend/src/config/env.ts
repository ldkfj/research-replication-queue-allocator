export function validateContractAddress(address: string | undefined | null): string | null {
  if (!address || typeof address !== 'string') {
    return null;
  }
  const clean = address.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(clean)) {
    return null;
  }
  if (clean.toLowerCase() === '0x0000000000000000000000000000000000000000') {
    return null;
  }
  return clean;
}

export function getContractAddress(): string | null {
  const envAddress =
    import.meta.env.VITE_GENLAYER_CONTRACT_ADDRESS ||
    import.meta.env.VITE_CONTRACT_ADDRESS ||
    '';
  return validateContractAddress(envAddress);
}

export function isContractConfigured(): boolean {
  return getContractAddress() !== null;
}
