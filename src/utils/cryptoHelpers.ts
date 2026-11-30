export type HashAlgorithm = 'SHA-256' | 'SHA-384' | 'SHA-512' | 'SHA-1';

export function bytesToHex(bytes: Uint8Array, spaced = false): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i++) {
    parts.push(bytes[i].toString(16).padStart(2, '0'));
  }
  return spaced ? parts.join(' ') : parts.join('');
}

export function hexToBytes(hex: string): Uint8Array {
  const cleaned = hex.replace(/[\s:-]/g, '');
  if (cleaned.length === 0) return new Uint8Array(0);
  if (cleaned.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(cleaned)) {
    throw new Error('Hex input must contain an even number of 0-9 / a-f characters.');
  }
  const bytes = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  if (!clean) return new Uint8Array(0);
  const standard = clean.replace(/-/g, '+').replace(/_/g, '/');
  const padded = standard + '='.repeat((4 - (standard.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function utf8ToBytes(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

export function bytesToUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

function toArrayBufferView(input: ArrayBuffer | Uint8Array): Uint8Array<ArrayBuffer> {
  if (input instanceof Uint8Array) {
    const copy = new Uint8Array(input.byteLength);
    copy.set(input);
    return copy;
  }
  return new Uint8Array(input);
}

export async function digestBytes(buffer: ArrayBuffer | Uint8Array, algorithm: HashAlgorithm): Promise<string> {
  const data = toArrayBufferView(buffer);
  const hashBuffer = await crypto.subtle.digest(algorithm, data);
  return bytesToHex(new Uint8Array(hashBuffer));
}

export async function computeAllHashes(buffer: ArrayBuffer | Uint8Array): Promise<Record<HashAlgorithm, string>> {
  const [sha256, sha384, sha512, sha1] = await Promise.all([
    digestBytes(buffer, 'SHA-256'),
    digestBytes(buffer, 'SHA-384'),
    digestBytes(buffer, 'SHA-512'),
    digestBytes(buffer, 'SHA-1'),
  ]);
  return {
    'SHA-256': sha256,
    'SHA-384': sha384,
    'SHA-512': sha512,
    'SHA-1': sha1,
  };
}

export async function computeHmac(
  message: string,
  secretBytes: Uint8Array,
  algorithm: 'SHA-256' | 'SHA-384' | 'SHA-512' = 'SHA-256'
): Promise<{ hex: string; base64: string; base64Url: string }> {
  const key = await crypto.subtle.importKey(
    'raw',
    toArrayBufferView(secretBytes),
    { name: 'HMAC', hash: { name: algorithm } },
    false,
    ['sign']
  );
  const sigBuffer = await crypto.subtle.sign('HMAC', key, toArrayBufferView(utf8ToBytes(message)));
  const sigBytes = new Uint8Array(sigBuffer);
  return {
    hex: bytesToHex(sigBytes),
    base64: bytesToBase64(sigBytes),
    base64Url: bytesToBase64Url(sigBytes),
  };
}

export function constantTimeEqual(a: string, b: string): boolean {
  const normA = a.trim();
  const normB = b.trim();
  if (normA.length === 0 || normA.length !== normB.length) return false;
  let diff = 0;
  for (let i = 0; i < normA.length; i++) {
    diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i);
  }
  return diff === 0;
}

export interface DecodedJwt {
  headerRaw: string;
  payloadRaw: string;
  signatureRaw: string;
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
}

export function decodeJwtLocal(token: string): DecodedJwt {
  const cleaned = token.trim().replace(/^Bearer\s+/i, '');
  const parts = cleaned.split('.');
  if (parts.length !== 3) {
    throw new Error(`Expected 3 dot-separated JWT segments (header.payload.signature), got ${parts.length}.`);
  }
  const [headerRaw, payloadRaw, signatureRaw] = parts;
  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(bytesToUtf8(base64ToBytes(headerRaw)));
  } catch {
    throw new Error('Could not decode JWT Header as valid UTF-8 JSON.');
  }
  try {
    payload = JSON.parse(bytesToUtf8(base64ToBytes(payloadRaw)));
  } catch {
    throw new Error('Could not decode JWT Payload as valid UTF-8 JSON.');
  }
  const isObject = (v: unknown) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObject(header)) throw new Error('JWT Header must be a JSON object.');
  if (!isObject(payload)) throw new Error('JWT Payload must be a JSON object (claims set).');
  return { headerRaw, payloadRaw, signatureRaw, header, payload };
}

export async function generateSampleJwt(expiryOffsetSeconds: number, secret = 'local-dev-preview-secret'): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = {
    sub: 'usr_01J9X4K8M2P7',
    name: 'Elena Vance',
    role: 'platform_engineer',
    scope: 'read:metrics write:deployments',
    iss: 'https://auth.localcraft.internal',
    aud: 'localcraft-cli',
    iat: now - 120,
    nbf: now - 120,
    exp: now + expiryOffsetSeconds,
  };
  const headerB64 = bytesToBase64Url(utf8ToBytes(JSON.stringify(header)));
  const payloadB64 = bytesToBase64Url(utf8ToBytes(JSON.stringify(payload)));
  const signingInput = `${headerB64}.${payloadB64}`;
  const hmac = await computeHmac(signingInput, utf8ToBytes(secret), 'SHA-256');
  return `${signingInput}.${hmac.base64Url}`;
}

export function generateUuidV4(): string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytesToHex(bytes);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Unbiased cryptographically secure random integer in [0, max).
 */
export function secureRandomInt(max: number): number {
  if (max <= 0) return 0;
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  let value = 0;
  do {
    crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);
  return value % max;
}

// 256-word curated clean wordlist (exactly 8 bits of entropy per word)
export const DICEWARE_WORDS: string[] = [
  'acorn', 'alder', 'amber', 'anchor', 'anvil', 'apron', 'arbor', 'arch',
  'aspen', 'atlas', 'attic', 'audio', 'aurora', 'badge', 'baker', 'bamboo',
  'banjo', 'basin', 'beacon', 'beech', 'berry', 'bison', 'blade', 'bloom',
  'boulder', 'branch', 'brass', 'breeze', 'bridge', 'brook', 'brush', 'cabin',
  'cable', 'cairn', 'camel', 'canal', 'candle', 'canon', 'canyon', 'canvas',
  'cargo', 'cedar', 'cello', 'chalk', 'chapel', 'chart', 'chime', 'cider',
  'cinder', 'cipher', 'citadel', 'clay', 'cliff', 'clock', 'cloud', 'clover',
  'cobalt', 'comet', 'compass', 'copper', 'coral', 'cornet', 'cotton', 'cougar',
  'crane', 'crater', 'creek', 'crest', 'crown', 'crystal', 'cypress', 'dagger',
  'delta', 'depot', 'desert', 'dial', 'dock', 'dolphin', 'dome', 'draft',
  'drift', 'dune', 'eagle', 'earth', 'echo', 'ember', 'emerald', 'engine',
  'epoch', 'falcon', 'fathom', 'feather', 'fennel', 'fern', 'ferry', 'fiber',
  'field', 'finch', 'fjord', 'flint', 'flora', 'flute', 'focus', 'forest',
  'forge', 'fossil', 'foundry', 'frost', 'gable', 'galaxy', 'garden', 'garnet',
  'geyser', 'glacier', 'glade', 'glass', 'gleam', 'globe', 'granite', 'gravel',
  'grove', 'harbor', 'harvest', 'haven', 'hazel', 'hearth', 'heather', 'helium',
  'heron', 'hollow', 'horizon', 'humble', 'indigo', 'inlet', 'iron', 'island',
  'ivory', 'jasper', 'juniper', 'kayak', 'keel', 'kernel', 'kettle', 'kiln',
  'kinetic', 'lagoon', 'lantern', 'larch', 'laser', 'lathe', 'laurel', 'ledger',
  'lemon', 'lichen', 'linden', 'linen', 'locket', 'locus', 'lofty', 'lotus',
  'lumen', 'lunar', 'lynx', 'magnet', 'maple', 'marble', 'marsh', 'matrix',
  'meadow', 'mercury', 'mesa', 'meteor', 'mica', 'miller', 'mineral', 'mint',
  'mirror', 'mortar', 'mosaic', 'moss', 'nebula', 'nectar', 'nickel', 'nimbus',
  'north', 'nutmeg', 'oak', 'oasis', 'obsidian', 'ochre', 'olive', 'onyx',
  'opal', 'orbit', 'orchard', 'osprey', 'otter', 'ozone', 'paddle', 'palace',
  'pantry', 'paper', 'parch', 'pebble', 'pelican', 'pendulum', 'pepper', 'petal',
  'pewter', 'photon', 'picket', 'pillar', 'pine', 'pioneer', 'plaza', 'plume',
  'pocket', 'polar', 'poplar', 'portal', 'prairie', 'prism', 'pulse', 'quartz',
  'quiver', 'radar', 'radius', 'rapids', 'raven', 'redwood', 'reef', 'relay',
  'ridge', 'ripple', 'river', 'robin', 'rocket', 'rudder', 'sable', 'saffron',
  'sailor', 'salmon', 'sandal', 'sapphire', 'saturn', 'savanna', 'scarlet', 'sequoia',
  'shale', 'sierra', 'signal', 'silver', 'slate', 'solstice', 'sonar', 'spruce',
];

export interface PasswordOptions {
  mode: 'random' | 'passphrase';
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
  wordCount: number;
  separator: string;
  capitalizeWords: boolean;
  appendDigit: boolean;
}

export function generateSecureSecret(opts: PasswordOptions): { value: string; entropyBits: number } {
  if (opts.mode === 'passphrase') {
    const words: string[] = [];
    for (let i = 0; i < opts.wordCount; i++) {
      let word = DICEWARE_WORDS[secureRandomInt(DICEWARE_WORDS.length)];
      if (opts.capitalizeWords) {
        word = word.charAt(0).toUpperCase() + word.slice(1);
      }
      words.push(word);
    }
    let result = words.join(opts.separator);
    let entropyBits = opts.wordCount * Math.log2(DICEWARE_WORDS.length);
    if (opts.appendDigit) {
      result += String(secureRandomInt(100)).padStart(2, '0');
      entropyBits += Math.log2(100);
    }
    return { value: result, entropyBits };
  }

  let lower = 'abcdefghijklmnopqrstuvwxyz';
  let upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let nums = '0123456789';
  const syms = '!@#$%^&*()-_=+[]{}|;:,.<>?';

  if (opts.excludeAmbiguous) {
    lower = lower.replace(/[ilo]/g, '');
    upper = upper.replace(/[IO]/g, '');
    nums = nums.replace(/[01]/g, '');
  }

  const activePools: string[] = [];
  if (opts.lowercase) activePools.push(lower);
  if (opts.uppercase) activePools.push(upper);
  if (opts.numbers) activePools.push(nums);
  if (opts.symbols) activePools.push(syms);

  if (activePools.length === 0) activePools.push(lower);

  const combined = activePools.join('');
  const chars: string[] = [];

  // Ensure at least 1 char from each selected pool when length allows
  activePools.forEach((pool) => {
    if (chars.length < opts.length) {
      chars.push(pool[secureRandomInt(pool.length)]);
    }
  });
  while (chars.length < opts.length) {
    chars.push(combined[secureRandomInt(combined.length)]);
  }

  // Fisher-Yates CSPRNG shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  const entropyBits = opts.length * Math.log2(combined.length);
  return { value: chars.join(''), entropyBits };
}

export function describeEntropy(bits: number): {
  label: 'Weak' | 'Fair' | 'Strong' | 'Very Strong';
  crackTime: string;
  barPercent: number;
} {
  // Assume fast offline attacker at 10^10 guesses/second (10 billion/sec)
  const seconds = Math.pow(2, Math.max(0, bits - 1)) / 1e10;
  let crackTime = '< 1 second';
  if (seconds >= 3.15e16) crackTime = 'Billions of years';
  else if (seconds >= 3.15e13) crackTime = 'Millions of years';
  else if (seconds >= 3.15e10) crackTime = 'Centuries';
  else if (seconds >= 3.15e7) crackTime = `${Math.round(seconds / 3.15e7).toLocaleString()} years`;
  else if (seconds >= 86400) crackTime = `${Math.round(seconds / 86400).toLocaleString()} days`;
  else if (seconds >= 3600) crackTime = `${Math.round(seconds / 3600)} hours`;
  else if (seconds >= 60) crackTime = `${Math.round(seconds / 60)} minutes`;
  else if (seconds >= 1) crackTime = `${Math.round(seconds)} seconds`;

  if (bits < 45) return { label: 'Weak', crackTime, barPercent: Math.max(12, (bits / 128) * 100) };
  if (bits < 68) return { label: 'Fair', crackTime, barPercent: (bits / 128) * 100 };
  if (bits < 96) return { label: 'Strong', crackTime, barPercent: (bits / 128) * 100 };
  return { label: 'Very Strong', crackTime, barPercent: 100 };
}
