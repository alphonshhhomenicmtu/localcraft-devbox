import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CopyButton } from '../components/CopyButton';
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
} from '../utils/cryptoHelpers';

function formatCountdown(secondsDelta: number): string {
  const abs = Math.abs(Math.floor(secondsDelta));
  const days = Math.floor(abs / 86400);
  const hrs = Math.floor((abs % 86400) / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  const secs = abs % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hrs > 0 || days > 0) parts.push(`${hrs}h`);
  if (mins > 0 || hrs > 0 || days > 0) parts.push(`${mins}m`);
  parts.push(`${secs}s`);
  return parts.join(' ');
}

function formatEpoch(sec: unknown): string {
  if (typeof sec !== 'number' || !Number.isFinite(sec)) return '—';
  const d = new Date(sec * 1000);
  return `${d.toLocaleString()} (${d.toISOString().replace('T', ' ').slice(0, 19)} UTC)`;
}

const CLAIM_DESCRIPTIONS: Record<string, string> = {
  iss: 'Issuer',
  sub: 'Subject',
  aud: 'Audience',
  exp: 'Expiration Time',
  nbf: 'Not Before',
  iat: 'Issued At',
  jti: 'JWT ID',
};

interface JwtBase64ToolProps {
  initialSubTab?: string;
  initialPreset?: Record<string, unknown>;
  onExportStateChange?: (state: { subTab: string; data: Record<string, unknown> }) => void;
}

export function JwtBase64Tool({
  initialSubTab,
  initialPreset,
  onExportStateChange,
}: JwtBase64ToolProps) {
  const [tab, setTab] = useState<'jwt' | 'encoding'>(
    initialSubTab === 'encoding' ? 'encoding' : 'jwt'
  );

  // JWT state
  const [jwtInput, setJwtInput] = useState<string>(
    typeof initialPreset?.jwtInput === 'string' ? initialPreset.jwtInput : ''
  );
  const [hmacSecret, setHmacSecret] = useState<string>('local-dev-preview-secret');
  const [verifyState, setVerifyState] = useState<'idle' | 'valid' | 'invalid' | 'unsupported'>('idle');
  const [nowSec, setNowSec] = useState<number>(() => Math.floor(Date.now() / 1000));

  // Bidirectional Encoding state
  const [utf8Text, setUtf8Text] = useState<string>(
    typeof initialPreset?.utf8Text === 'string'
      ? initialPreset.utf8Text
      : 'LocalCraft DevBox — 100% client-side encoding'
  );
  const [base64Text, setBase64Text] = useState<string>('');
  const [base64UrlText, setBase64UrlText] = useState<string>('');
  const [hexText, setHexText] = useState<string>('');
  const [hexSpaced, setHexSpaced] = useState<boolean>(true);
  const [encodingError, setEncodingError] = useState<string | null>(null);
  const [byteLength, setByteLength] = useState<number>(0);

  // Generate an initial fresh local sample JWT if none provided via preset
  useEffect(() => {
    if (!jwtInput) {
      generateSampleJwt(3600, 'local-dev-preview-secret').then((token) => {
        setJwtInput(token);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Initialize encoding fields from initial utf8Text
  useEffect(() => {
    syncFromBytes(utf8ToBytes(utf8Text), 'utf8');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (initialSubTab === 'jwt' || initialSubTab === 'encoding') {
      setTab(initialSubTab);
    }
  }, [initialSubTab]);

  // 1-second tick for live JWT expiration countdown
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    onExportStateChange?.({
      subTab: tab,
      data: tab === 'jwt' ? { jwtInput: jwtInput.slice(0, 1500) } : { utf8Text: utf8Text.slice(0, 1000) },
    });
  }, [tab, jwtInput, utf8Text, onExportStateChange]);

  const decoded = useMemo(() => {
    if (!jwtInput.trim()) return { data: null, error: null };
    try {
      return { data: decodeJwtLocal(jwtInput), error: null };
    } catch (err) {
      return {
        data: null,
        error: err instanceof Error ? err.message : 'Invalid JWT format.',
      };
    }
  }, [jwtInput]);

  // Local Web Crypto HMAC signature verification for HS256 / HS384 / HS512
  useEffect(() => {
    let active = true;
    const verify = async () => {
      if (!decoded.data || !hmacSecret) {
        if (active) setVerifyState('idle');
        return;
      }
      const alg = String(decoded.data.header.alg || '');
      const hashMap: Record<string, 'SHA-256' | 'SHA-384' | 'SHA-512'> = {
        HS256: 'SHA-256',
        HS384: 'SHA-384',
        HS512: 'SHA-512',
      };
      const hashAlg = hashMap[alg];
      if (!hashAlg) {
        if (active) setVerifyState('unsupported');
        return;
      }
      try {
        const signingInput = `${decoded.data.headerRaw}.${decoded.data.payloadRaw}`;
        const computed = await computeHmac(signingInput, utf8ToBytes(hmacSecret), hashAlg);
        const matches = constantTimeEqual(computed.base64Url, decoded.data.signatureRaw);
        if (active) setVerifyState(matches ? 'valid' : 'invalid');
      } catch {
        if (active) setVerifyState('invalid');
      }
    };
    verify();
    return () => {
      active = false;
    };
  }, [decoded.data, hmacSecret]);

  const expiryStatus = useMemo(() => {
    const exp = decoded.data?.payload.exp;
    const nbf = decoded.data?.payload.nbf;
    if (typeof nbf === 'number' && nowSec < nbf) {
      return {
        state: 'pending' as const,
        label: `Not yet active · Starts in ${formatCountdown(nbf - nowSec)}`,
      };
    }
    if (typeof exp !== 'number') {
      return { state: 'none' as const, label: 'No expiration (exp) claim present' };
    }
    const delta = exp - nowSec;
    if (delta <= 0) {
      return {
        state: 'expired' as const,
        label: `Expired · ${formatCountdown(delta)} ago`,
      };
    }
    return {
      state: 'active' as const,
      label: `Valid · Expires in ${formatCountdown(delta)}`,
    };
  }, [decoded.data, nowSec]);

  const syncFromBytes = (
    bytes: Uint8Array,
    source: 'utf8' | 'base64' | 'base64url' | 'hex',
    nextHexSpaced = hexSpaced
  ) => {
    setByteLength(bytes.length);
    setEncodingError(null);
    if (source !== 'utf8') setUtf8Text(bytesToUtf8(bytes));
    if (source !== 'base64') setBase64Text(bytesToBase64(bytes));
    if (source !== 'base64url') setBase64UrlText(bytesToBase64Url(bytes));
    if (source !== 'hex') setHexText(bytesToHex(bytes, nextHexSpaced));
  };

  const handleUtf8Change = (val: string) => {
    setUtf8Text(val);
    syncFromBytes(utf8ToBytes(val), 'utf8');
  };

  const handleBase64Change = (val: string) => {
    setBase64Text(val);
    try {
      const bytes = base64ToBytes(val);
      syncFromBytes(bytes, 'base64');
    } catch {
      setEncodingError('Invalid Base64 string.');
    }
  };

  const handleBase64UrlChange = (val: string) => {
    setBase64UrlText(val);
    try {
      const bytes = base64ToBytes(val);
      syncFromBytes(bytes, 'base64url');
    } catch {
      setEncodingError('Invalid Base64URL string.');
    }
  };

  const handleHexChange = (val: string) => {
    setHexText(val);
    try {
      const bytes = hexToBytes(val);
      syncFromBytes(bytes, 'hex');
    } catch (err) {
      setEncodingError(err instanceof Error ? err.message : 'Invalid Hex string.');
    }
  };

  const handleToggleHexSpaced = () => {
    const next = !hexSpaced;
    setHexSpaced(next);
    try {
      // Re-format from the current hex so binary (non-UTF-8) bytes survive the toggle.
      setHexText(bytesToHex(hexToBytes(hexText), next));
    } catch {
      // Hex field is mid-edit and invalid: leave it untouched.
    }
  };

  const handleLoadSampleToken = async (offsetSec: number) => {
    const token = await generateSampleJwt(offsetSec, hmacSecret || 'local-dev-preview-secret');
    setJwtInput(token);
  };

  return (
    <div className="space-y-5">
      {/* Mode bar & explicit Zero-Upload notice */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
          role="tablist"
          aria-label="JWT and Encoding mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'jwt'}
            onClick={() => setTab('jwt')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'jwt'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            JWT Inspector
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'encoding'}
            onClick={() => setTab('encoding')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'encoding'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            Base64 / Base64URL / Hex / UTF-8
          </button>
        </div>

        <div className="inline-flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>Never leaves your browser · 100% offline decoding</span>
        </div>
      </div>

      {tab === 'jwt' ? (
        <div className="space-y-4">
          {/* JWT Input Box */}
          <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900">
              <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Encoded JWT (paste raw token or Bearer string)
              </span>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => handleLoadSampleToken(3600)}
                  className="text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium whitespace-nowrap"
                >
                  Sample +1h
                </button>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <button
                  type="button"
                  onClick={() => handleLoadSampleToken(-300)}
                  className="text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 font-medium whitespace-nowrap"
                >
                  Sample Expired
                </button>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <CopyButton text={jwtInput} size="xs" />
              </div>
            </div>

            <textarea
              value={jwtInput}
              onChange={(e) => setJwtInput(e.target.value)}
              spellCheck={false}
              rows={4}
              placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
              aria-label="Encoded JWT token input"
              className="w-full p-4 font-mono text-[13px] leading-relaxed bg-transparent text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-600 break-all"
            />

            {decoded.data && (
              <div className="px-4 py-2.5 border-t border-zinc-100 dark:border-zinc-800/80 bg-zinc-50/40 dark:bg-zinc-950/40 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 font-mono tabular-nums">
                  <Clock className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                  <span
                    className={
                      expiryStatus.state === 'active'
                        ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                        : expiryStatus.state === 'expired'
                          ? 'text-red-600 dark:text-red-400 font-medium'
                          : expiryStatus.state === 'pending'
                            ? 'text-amber-700 dark:text-amber-400 font-medium'
                            : 'text-zinc-500 dark:text-zinc-400'
                    }
                  >
                    {expiryStatus.label}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                  <span className="text-blue-600 dark:text-blue-400">
                    Header ({decoded.data.headerRaw.length} chars)
                  </span>
                  <span>·</span>
                  <span className="text-emerald-700 dark:text-emerald-400">
                    Payload ({decoded.data.payloadRaw.length} chars)
                  </span>
                  <span>·</span>
                  <span className="text-amber-700 dark:text-amber-400">
                    Signature ({decoded.data.signatureRaw.length} chars)
                  </span>
                </div>
              </div>
            )}
          </div>

          {decoded.error ? (
            <div className="rounded-lg border border-red-200 bg-red-50/80 dark:border-red-900/60 dark:bg-red-950/30 p-4 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <p className="text-xs font-mono text-red-700 dark:text-red-300">{decoded.error}</p>
            </div>
          ) : decoded.data ? (
            <>
              {/* Decoded Header & Payload */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                <div className="flex flex-col rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900">
                    <span className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                      Header · Algorithm & Token Type
                    </span>
                    <CopyButton text={JSON.stringify(decoded.data.header, null, 2)} size="xs" />
                  </div>
                  <pre className="p-4 font-mono text-[13px] leading-relaxed overflow-auto flex-1 text-zinc-900 dark:text-zinc-100">
                    {JSON.stringify(decoded.data.header, null, 2)}
                  </pre>
                </div>

                <div className="flex flex-col rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900">
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      Payload · Claims Data
                    </span>
                    <CopyButton text={JSON.stringify(decoded.data.payload, null, 2)} size="xs" />
                  </div>
                  <pre className="p-4 font-mono text-[13px] leading-relaxed overflow-auto flex-1 text-zinc-900 dark:text-zinc-100">
                    {JSON.stringify(decoded.data.payload, null, 2)}
                  </pre>
                </div>
              </div>

              {/* Registered Claims Table + Local HMAC Verifier */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
                <div className="lg:col-span-2 rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Decoded Claims Breakdown
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                          <th className="py-2 px-4">Claim</th>
                          <th className="py-2 px-4">Value / Interpreted Timestamp</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 text-xs">
                        {Object.entries(decoded.data.payload).map(([k, v]) => {
                          const isEpoch = k === 'exp' || k === 'iat' || k === 'nbf';
                          return (
                            <tr key={k}>
                              <td className="py-2.5 px-4 whitespace-nowrap align-top">
                                <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                                  {k}
                                </span>
                                {CLAIM_DESCRIPTIONS[k] && (
                                  <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                                    {CLAIM_DESCRIPTIONS[k]}
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-4 font-mono tabular-nums text-zinc-700 dark:text-zinc-300 break-all">
                                {isEpoch ? (
                                  <div>
                                    <div>{String(v)}</div>
                                    <div className="text-[11px] font-sans text-zinc-500 dark:text-zinc-400 mt-0.5">
                                      {formatEpoch(v)}
                                    </div>
                                  </div>
                                ) : typeof v === 'object' ? (
                                  JSON.stringify(v)
                                ) : (
                                  String(v)
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Local HMAC Verification */}
                <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 p-4 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div>
                      <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Local HMAC Signature Verifier
                      </h3>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                        Optionally verify HS256 / HS384 / HS512 signatures using Web Crypto without network calls.
                      </p>
                    </div>
                    <div>
                      <label
                        htmlFor="jwt-hmac-secret"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                      >
                        Signing Secret (UTF-8)
                      </label>
                      <input
                        id="jwt-hmac-secret"
                        type="text"
                        value={hmacSecret}
                        onChange={(e) => setHmacSecret(e.target.value)}
                        placeholder="Enter shared HMAC secret…"
                        className="w-full rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                    </div>
                  </div>

                  <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800/80 text-xs">
                    {verifyState === 'valid' && (
                      <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-medium">
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                        <span>Signature Verified ({String(decoded.data.header.alg)})</span>
                      </div>
                    )}
                    {verifyState === 'invalid' && (
                      <div className="flex items-center gap-2 text-red-600 dark:text-red-400 font-medium">
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                        <span>Invalid Signature for this secret</span>
                      </div>
                    )}
                    {verifyState === 'unsupported' && (
                      <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-medium">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>
                          Algorithm {String(decoded.data.header.alg || 'unknown')} requires asymmetric public key
                        </span>
                      </div>
                    )}
                    {verifyState === 'idle' && (
                      <span className="text-zinc-500 dark:text-zinc-400">
                        Enter a secret to verify signature locally.
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </div>
      ) : (
        /* Base64 / Base64URL / Hex / UTF-8 Bidirectional Converter */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <div className="flex items-center gap-2 font-mono tabular-nums">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Synchronized 4-way encoding · {byteLength} raw bytes</span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleToggleHexSpaced}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Hex spacing: {hexSpaced ? 'Spaced bytes' : 'Compact'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleUtf8Change('')}
                className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              >
                Clear All
              </button>
            </div>
          </div>

          {encodingError && (
            <div className="rounded-lg border border-red-200 bg-red-50/80 dark:border-red-900/60 dark:bg-red-950/30 px-4 py-2.5 flex items-center gap-2 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{encodingError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* UTF-8 */}
            <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900">
                <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  UTF-8 Plain Text
                </span>
                <CopyButton text={utf8Text} size="xs" />
              </div>
              <textarea
                value={utf8Text}
                onChange={(e) => handleUtf8Change(e.target.value)}
                rows={5}
                spellCheck={false}
                placeholder="Type or paste UTF-8 text…"
                className="w-full p-4 font-mono text-[13px] leading-relaxed bg-transparent text-zinc-900 focus:outline-none dark:text-zinc-100"
              />
            </div>

            {/* Standard Base64 */}
            <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900">
                <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  Base64 (RFC 4648 Standard)
                </span>
                <CopyButton text={base64Text} size="xs" />
              </div>
              <textarea
                value={base64Text}
                onChange={(e) => handleBase64Change(e.target.value)}
                rows={5}
                spellCheck={false}
                placeholder="Base64 encoded output…"
                className="w-full p-4 font-mono text-[13px] leading-relaxed bg-transparent text-zinc-900 focus:outline-none dark:text-zinc-100 break-all"
              />
            </div>

            {/* Base64URL */}
            <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900">
                <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  Base64URL (JWT / URL-Safe, unpadded)
                </span>
                <CopyButton text={base64UrlText} size="xs" />
              </div>
              <textarea
                value={base64UrlText}
                onChange={(e) => handleBase64UrlChange(e.target.value)}
                rows={5}
                spellCheck={false}
                placeholder="Base64URL encoded output…"
                className="w-full p-4 font-mono text-[13px] leading-relaxed bg-transparent text-zinc-900 focus:outline-none dark:text-zinc-100 break-all"
              />
            </div>

            {/* Hexadecimal */}
            <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900">
                <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  Hexadecimal (Base16)
                </span>
                <CopyButton text={hexText} size="xs" />
              </div>
              <textarea
                value={hexText}
                onChange={(e) => handleHexChange(e.target.value)}
                rows={5}
                spellCheck={false}
                placeholder="4c 6f 63 61 6c..."
                className="w-full p-4 font-mono text-[13px] leading-relaxed bg-transparent text-zinc-900 focus:outline-none dark:text-zinc-100 break-all"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
