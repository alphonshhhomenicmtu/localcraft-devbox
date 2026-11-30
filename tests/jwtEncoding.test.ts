import { describe, expect, it } from 'vitest';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToBase64Url,
  bytesToHex,
  bytesToUtf8,
  computeHmac,
  constantTimeEqual,
  decodeJwtLocal,
  generateSampleJwt,
  hexToBytes,
  utf8ToBytes,
} from '../src/utils/cryptoHelpers';

// Public sample token from RFC 7519 tooling (HS256, secret "your-256-bit-secret").
const SAMPLE_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
  'eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.' +
  'SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

describe('JWT decode', () => {
  it('decodes header and payload offline', () => {
    const jwt = decodeJwtLocal(SAMPLE_JWT);
    expect(jwt.header).toEqual({ alg: 'HS256', typ: 'JWT' });
    expect(jwt.payload).toEqual({ sub: '1234567890', name: 'John Doe', iat: 1516239022 });
  });

  it('strips a "Bearer " prefix and surrounding whitespace', () => {
    expect(decodeJwtLocal(`  Bearer ${SAMPLE_JWT}\n`).payload.sub).toBe('1234567890');
  });

  it('verifies the HS256 signature with Web Crypto', async () => {
    const jwt = decodeJwtLocal(SAMPLE_JWT);
    const sig = await computeHmac(`${jwt.headerRaw}.${jwt.payloadRaw}`, utf8ToBytes('your-256-bit-secret'));
    expect(constantTimeEqual(sig.base64Url, jwt.signatureRaw)).toBe(true);
    const wrong = await computeHmac(`${jwt.headerRaw}.${jwt.payloadRaw}`, utf8ToBytes('wrong-secret'));
    expect(constantTimeEqual(wrong.base64Url, jwt.signatureRaw)).toBe(false);
  });

  it('rejects tokens with the wrong segment count', () => {
    expect(() => decodeJwtLocal('a.b')).toThrow(/3 dot-separated/);
  });

  it('rejects a payload that is valid JSON but not an object (previously crashed the inspector)', () => {
    const header = bytesToBase64Url(utf8ToBytes('{"alg":"none"}'));
    for (const body of ['null', '42', '["a"]']) {
      const token = `${header}.${bytesToBase64Url(utf8ToBytes(body))}.`;
      expect(() => decodeJwtLocal(token)).toThrow(/must be a JSON object/);
    }
  });

  it('generates sample tokens that decode with the requested expiry', async () => {
    const before = Math.floor(Date.now() / 1000);
    const jwt = decodeJwtLocal(await generateSampleJwt(3600));
    expect(jwt.payload.exp).toBeGreaterThanOrEqual(before + 3600);
    expect(jwt.signatureRaw).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});

describe('Base64 / Base64URL / Hex', () => {
  const bytes = new Uint8Array([0xfb, 0xff, 0xbf, 0x00, 0x7e]);

  it('uses URL-safe alphabet without padding for Base64URL', () => {
    expect(bytesToBase64(bytes)).toBe('+/+/AH4=');
    expect(bytesToBase64Url(bytes)).toBe('-_-_AH4');
  });

  it('decodes both alphabets, with or without padding', () => {
    expect(Array.from(base64ToBytes('+/+/AH4='))).toEqual(Array.from(bytes));
    expect(Array.from(base64ToBytes('-_-_AH4'))).toEqual(Array.from(bytes));
  });

  it('round-trips multi-byte UTF-8', () => {
    const text = 'naïve café — Ελληνικά, привет 🚀';
    expect(bytesToUtf8(base64ToBytes(bytesToBase64Url(utf8ToBytes(text))))).toBe(text);
  });

  it('round-trips hex, accepting spaces, colons and dashes', () => {
    expect(bytesToHex(bytes, true)).toBe('fb ff bf 00 7e');
    expect(Array.from(hexToBytes('FB:FF-BF 00 7e'))).toEqual(Array.from(bytes));
    expect(() => hexToBytes('abc')).toThrow(/even number/);
  });

  it('keeps non-UTF-8 binary intact through hex re-formatting', () => {
    const binary = new Uint8Array([0xc3, 0x28, 0xff]); // invalid UTF-8
    const spaced = bytesToHex(binary, true);
    expect(bytesToHex(hexToBytes(spaced), false)).toBe('c328ff');
  });
});
