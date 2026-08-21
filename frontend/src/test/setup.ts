import '@testing-library/react';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// Automatically clean up rendered React components after each test
afterEach(() => {
  cleanup();
});

// Setup mock window objects if necessary
if (typeof window !== 'undefined') {
  if (!window.crypto) {
    // @ts-ignore
    window.crypto = {};
  }
}
