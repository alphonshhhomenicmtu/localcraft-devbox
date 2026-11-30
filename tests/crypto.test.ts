import { describe, expect, it } from 'vitest';
import {
  DICEWARE_WORDS,
  computeAllHashes,
  computeHmac,
  constantTimeEqual,
  describeEntropy,
  digestBytes,
  generateSecureSecret,
  generateUuidV4,
  hexToBytes,
  secureRandomInt,
  utf8ToBytes,
  type PasswordOptions,
} from '../src/utils/cryptoHelpers';

describe('Web Crypto digests (NIST FIPS 180-4 vectors)', () => {
  it('SHA-256("abc")', async () => {
    expect(await digestBytes(utf8ToBytes('abc'), 'SHA-256')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
  });

  it('SHA-256 of the 448-bit message', async () => {
    const msg = 'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq';
    expect(await digestBytes(utf8ToBytes(msg), 'SHA-256')).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'
    );
  });

  it('SHA-256 of the empty string', async () => {
    expect(await digestBytes(new Uint8Array(0), 'SHA-256')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    );
  });

  it('SHA-384 and SHA-512 of "abc" in one pass', async () => {
    const all = await computeAllHashes(utf8ToBytes('abc'));
    expect(all['SHA-384']).toBe(
      'cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7'
    );
    expect(all['SHA-512']).toBe(
      'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f'
    );
  });

  it('hashes a subarray view by its own bytes, not the whole backing buffer', async () => {
    const backing = utf8ToBytes('xxabcxx');
    expect(await digestBytes(backing.subarray(2, 5), 'SHA-256')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
  });
});

describe('HMAC (RFC 4231)', () => {
  it('test case 2: key "Jefe"', async () => {
    const res = await computeHmac('what do ya want for nothing?', utf8ToBytes('Jefe'), 'SHA-256');
    expect(res.hex).toBe('5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
  });

  it('test case 1: 20-byte 0x0b key', async () => {
    const res = await computeHmac('Hi There', hexToBytes('0b'.repeat(20)), 'SHA-256');
    expect(res.hex).toBe('b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7');
  });

  it('constant-time compare rejects empty and length-mismatched input', () => {
    expect(constantTimeEqual('abc', 'abc')).toBe(true);
    expect(constantTimeEqual('abc', 'abd')).toBe(false);
    expect(constantTimeEqual('', '')).toBe(false);
    expect(constantTimeEqual('abc', 'abcd')).toBe(false);
  });
});

describe('UUID & secret generation', () => {
  it('produces unique RFC 4122 v4 UUIDs', () => {
    const ids = Array.from({ length: 500 }, generateUuidV4);
    for (const id of ids) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('secureRandomInt stays in range', () => {
    for (let i = 0; i < 2000; i++) {
      const n = secureRandomInt(7);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(7);
    }
  });

  it('wordlist has exactly 256 unique words (8 bits each)', () => {
    expect(DICEWARE_WORDS).toHaveLength(256);
    expect(new Set(DICEWARE_WORDS).size).toBe(256);
  });

  const base: PasswordOptions = {
    mode: 'random',
    length: 24,
    uppercase: true,
    lowercase: true,
    numbers: true,
    symbols: true,
    excludeAmbiguous: false,
    wordCount: 5,
    separator: '-',
    capitalizeWords: false,
    appendDigit: false,
  };

  it('random passwords include every selected character pool', () => {
    for (let i = 0; i < 50; i++) {
      const { value } = generateSecureSecret(base);
      expect(value).toHaveLength(24);
      expect(value).toMatch(/[a-z]/);
      expect(value).toMatch(/[A-Z]/);
      expect(value).toMatch(/\d/);
      expect(value).toMatch(/[^A-Za-z0-9]/);
    }
  });

  it('excludes ambiguous characters when asked', () => {
    const { value } = generateSecureSecret({ ...base, length: 400, symbols: false, excludeAmbiguous: true });
    expect(value).not.toMatch(/[ilo IO01]/);
  });

  it('passphrases report 8 bits of entropy per word', () => {
    const { value, entropyBits } = generateSecureSecret({ ...base, mode: 'passphrase', wordCount: 6 });
    expect(value.split('-')).toHaveLength(6);
    expect(entropyBits).toBe(48);
    expect(describeEntropy(128).label).toBe('Very Strong');
    expect(describeEntropy(30).label).toBe('Weak');
  });
});
