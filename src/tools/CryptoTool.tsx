import {
  CheckCircle2,
  FileUp,
  Fingerprint,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ChangeEvent, DragEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CopyButton } from '../components/CopyButton';
import {
  HashAlgorithm,
  PasswordOptions,
  computeAllHashes,
  computeHmac,
  constantTimeEqual,
  describeEntropy,
  generateSecureSecret,
  generateUuidV4,
  hexToBytes,
  utf8ToBytes,
} from '../utils/cryptoHelpers';
import { formatBytes } from '../utils/presetUrl';

interface CryptoToolProps {
  initialSubTab?: string;
  onExportStateChange?: (state: { subTab: string; data: Record<string, unknown> }) => void;
}

export function CryptoTool({ initialSubTab, onExportStateChange }: CryptoToolProps) {
  const [tab, setTab] = useState<'hash' | 'hmac' | 'secrets'>(
    initialSubTab === 'hmac' || initialSubTab === 'secrets' ? initialSubTab : 'hash'
  );

  // Hash & File state
  const [hashText, setHashText] = useState<string>('LocalCraft DevBox — verified client-side integrity');
  const [droppedFile, setDroppedFile] = useState<{ name: string; size: number; ms: number } | null>(
    null
  );
  const [hashes, setHashes] = useState<Record<HashAlgorithm, string>>({
    'SHA-256': '',
    'SHA-384': '',
    'SHA-512': '',
    'SHA-1': '',
  });
  const [uppercaseHash, setUppercaseHash] = useState<boolean>(false);
  const [expectedChecksum, setExpectedChecksum] = useState<string>('');
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isHashingFile, setIsHashingFile] = useState<boolean>(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // HMAC state
  const [hmacMessage, setHmacMessage] = useState<string>('{"event":"invoice.paid","amount":9900}');
  const [hmacSecret, setHmacSecret] = useState<string>('whsec_local_test_key_2026');
  const [hmacKeyMode, setHmacKeyMode] = useState<'utf8' | 'hex'>('utf8');
  const [hmacResult, setHmacResult] = useState<{ hex: string; base64: string; error?: string }>({
    hex: '',
    base64: '',
  });
  const [hmacExpected, setHmacExpected] = useState<string>('');

  // UUID & Password state
  const [uuidCount, setUuidCount] = useState<number>(5);
  const [uuidUppercase, setUuidUppercase] = useState<boolean>(false);
  const [uuidCompact, setUuidCompact] = useState<boolean>(false);
  const [uuids, setUuids] = useState<string[]>(() => Array.from({ length: 5 }, generateUuidV4));

  const [pwOpts, setPwOpts] = useState<PasswordOptions>({
    mode: 'passphrase',
    length: 24,
    uppercase: true,
    lowercase: true,
    numbers: true,
    symbols: true,
    excludeAmbiguous: true,
    wordCount: 5,
    separator: '-',
    capitalizeWords: false,
    appendDigit: true,
  });
  const [generatedSecret, setGeneratedSecret] = useState<{ value: string; entropyBits: number }>(() =>
    generateSecureSecret({
      mode: 'passphrase',
      length: 24,
      uppercase: true,
      lowercase: true,
      numbers: true,
      symbols: true,
      excludeAmbiguous: true,
      wordCount: 5,
      separator: '-',
      capitalizeWords: false,
      appendDigit: true,
    })
  );

  useEffect(() => {
    if (initialSubTab === 'hash' || initialSubTab === 'hmac' || initialSubTab === 'secrets') {
      setTab(initialSubTab);
    }
  }, [initialSubTab]);

  useEffect(() => {
    onExportStateChange?.({ subTab: tab, data: {} });
  }, [tab, onExportStateChange]);

  // Compute text hashes when not in file mode
  useEffect(() => {
    if (droppedFile) return;
    let active = true;
    computeAllHashes(utf8ToBytes(hashText)).then((res) => {
      if (active) setHashes(res);
    });
    return () => {
      active = false;
    };
  }, [hashText, droppedFile]);

  // Compute HMAC-SHA256
  useEffect(() => {
    let active = true;
    const run = async () => {
      if (!hmacSecret) {
        if (active) setHmacResult({ hex: '', base64: '' });
        return;
      }
      try {
        const keyBytes = hmacKeyMode === 'hex' ? hexToBytes(hmacSecret) : utf8ToBytes(hmacSecret);
        if (keyBytes.length === 0) {
          if (active) setHmacResult({ hex: '', base64: '', error: 'Secret key cannot be empty.' });
          return;
        }
        const res = await computeHmac(hmacMessage, keyBytes, 'SHA-256');
        if (active) setHmacResult({ hex: res.hex, base64: res.base64 });
      } catch (err) {
        if (active) {
          setHmacResult({
            hex: '',
            base64: '',
            error: err instanceof Error ? err.message : 'Unable to compute HMAC.',
          });
        }
      }
    };
    run();
    return () => {
      active = false;
    };
  }, [hmacMessage, hmacSecret, hmacKeyMode]);

  const regenerateUuids = useCallback((count = uuidCount) => {
    setUuids(Array.from({ length: count }, generateUuidV4));
  }, [uuidCount]);

  const regenerateSecret = useCallback((opts: PasswordOptions = pwOpts) => {
    setGeneratedSecret(generateSecureSecret(opts));
  }, [pwOpts]);

  const updatePwOpts = (patch: Partial<PasswordOptions>) => {
    const next = { ...pwOpts, ...patch };
    setPwOpts(next);
    setGeneratedSecret(generateSecureSecret(next));
  };

  const processLocalFile = async (file: File) => {
    setIsHashingFile(true);
    setFileError(null);
    try {
      const t0 = performance.now();
      const buffer = await file.arrayBuffer();
      const computed = await computeAllHashes(buffer);
      const elapsed = Math.max(1, Math.round(performance.now() - t0));
      setHashes(computed);
      setDroppedFile({ name: file.name, size: file.size, ms: elapsed });
    } catch (err) {
      setFileError(
        `Could not hash "${file.name}" locally: ${err instanceof Error ? err.message : 'read failed'}. ` +
          'Very large files may exceed browser memory limits.'
      );
    } finally {
      setIsHashingFile(false);
    }
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processLocalFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processLocalFile(file);
  };

  const checksumMatchAlg = useMemo(() => {
    const target = expectedChecksum.trim().toLowerCase();
    if (!target) return null;
    for (const alg of ['SHA-256', 'SHA-384', 'SHA-512', 'SHA-1'] as HashAlgorithm[]) {
      if (constantTimeEqual(hashes[alg].toLowerCase(), target)) return alg;
    }
    return 'mismatch' as const;
  }, [expectedChecksum, hashes]);

  const hmacVerification = useMemo(() => {
    const target = hmacExpected.trim();
    if (!target || !hmacResult.hex) return 'idle' as const;
    if (
      constantTimeEqual(hmacResult.hex.toLowerCase(), target.toLowerCase()) ||
      constantTimeEqual(hmacResult.base64, target)
    ) {
      return 'valid' as const;
    }
    return 'invalid' as const;
  }, [hmacExpected, hmacResult]);

  const formattedUuids = useMemo(() => {
    return uuids.map((u) => {
      let s = uuidCompact ? u.replace(/-/g, '') : u;
      if (uuidUppercase) s = s.toUpperCase();
      return s;
    });
  }, [uuids, uuidUppercase, uuidCompact]);

  const entropyInfo = useMemo(
    () => describeEntropy(generatedSecret.entropyBits),
    [generatedSecret.entropyBits]
  );

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
          role="tablist"
          aria-label="Web Crypto tools"
        >
          {(
            [
              ['hash', 'SHA Hash & Files'],
              ['hmac', 'HMAC-SHA256'],
              ['secrets', 'UUID v4 & Passphrase'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === id
                  ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <span className="text-xs text-zinc-500 dark:text-zinc-400">
          Powered by native browser <code className="font-mono text-zinc-700 dark:text-zinc-300">crypto.subtle</code>
        </span>
      </div>

      {tab === 'hash' && (
        <div className="space-y-4">
          {/* Text + Local File Drop Zone */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
            <div className="lg:col-span-2 flex flex-col rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  {droppedFile ? 'Hashing Local File (clear file to hash text)' : 'UTF-8 Text Input'}
                </span>
                <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                  {droppedFile ? formatBytes(droppedFile.size) : formatBytes(utf8ToBytes(hashText).length)}
                </span>
              </div>
              <textarea
                value={hashText}
                onChange={(e) => {
                  setDroppedFile(null);
                  setHashText(e.target.value);
                }}
                rows={5}
                spellCheck={false}
                placeholder="Enter text to compute SHA-256, SHA-384, and SHA-512 digests…"
                className="w-full flex-1 p-4 font-mono text-[13px] leading-relaxed bg-transparent text-zinc-900 focus:outline-none dark:text-zinc-100"
              />
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`rounded-lg border border-dashed p-5 flex flex-col items-center justify-center text-center transition-colors ${
                isDragging
                  ? 'border-blue-500 bg-blue-50/60 dark:bg-blue-950/30'
                  : 'border-zinc-300 bg-white dark:border-zinc-700 dark:bg-zinc-900/50'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                onChange={handleFileInput}
                className="hidden"
                aria-label="Choose local file to hash"
              />
              {droppedFile ? (
                <div className="space-y-2.5 w-full">
                  <div className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 mx-auto">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate px-2">
                    {droppedFile.name}
                  </div>
                  <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {formatBytes(droppedFile.size)} · {droppedFile.ms} ms local
                  </div>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-1.5 text-xs font-medium rounded-md border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 whitespace-nowrap"
                    >
                      Replace File
                    </button>
                    <button
                      type="button"
                      onClick={() => setDroppedFile(null)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Clear</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <FileUp className="w-6 h-6 text-zinc-400 mx-auto" />
                  <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    {isHashingFile ? 'Computing digests locally…' : 'Drop any local file to hash'}
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-[220px]">
                    Read via ArrayBuffer in memory. Zero bytes leave your device.
                  </p>
                  {fileError && (
                    <p role="alert" className="text-xs text-red-600 dark:text-red-400 max-w-[260px]">
                      {fileError}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 transition-colors whitespace-nowrap"
                  >
                    Select Local File
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Computed Digests Table */}
          <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900">
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Computed Digests
              </span>
              <button
                type="button"
                onClick={() => setUppercaseHash((u) => !u)}
                className="text-xs font-mono text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              >
                Case: {uppercaseHash ? 'UPPERCASE' : 'lowercase'}
              </button>
            </div>
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
              {(['SHA-256', 'SHA-384', 'SHA-512', 'SHA-1'] as HashAlgorithm[]).map((alg) => {
                const val = uppercaseHash ? hashes[alg].toUpperCase() : hashes[alg];
                const matched = checksumMatchAlg === alg;
                return (
                  <div
                    key={alg}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 ${
                      matched ? 'bg-emerald-50/60 dark:bg-emerald-950/30' : ''
                    }`}
                  >
                    <div className="w-28 shrink-0 flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {alg}
                      </span>
                      {alg === 'SHA-1' && (
                        <span className="text-[11px] text-zinc-400 dark:text-zinc-500">legacy</span>
                      )}
                    </div>
                    <code className="flex-1 font-mono text-xs text-zinc-700 dark:text-zinc-300 break-all select-all">
                      {val || '…'}
                    </code>
                    <div className="shrink-0 flex items-center gap-2">
                      {matched && (
                        <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          Verified
                        </span>
                      )}
                      <CopyButton text={val} size="xs" />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Expected Checksum Verifier */}
          <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <label
              htmlFor="expected-checksum"
              className="text-xs font-medium text-zinc-700 dark:text-zinc-300 whitespace-nowrap shrink-0"
            >
              Verify Checksum
            </label>
            <input
              id="expected-checksum"
              type="text"
              value={expectedChecksum}
              onChange={(e) => setExpectedChecksum(e.target.value)}
              spellCheck={false}
              placeholder="Paste expected SHA-256 / SHA-384 / SHA-512 hex digest to compare…"
              className="flex-1 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-1.5 font-mono text-xs text-zinc-900 focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
            />
            {checksumMatchAlg && checksumMatchAlg !== 'mismatch' && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                <CheckCircle2 className="w-4 h-4" />
                <span>Matches {checksumMatchAlg}</span>
              </span>
            )}
            {checksumMatchAlg === 'mismatch' && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 dark:text-red-400 whitespace-nowrap shrink-0">
                <ShieldAlert className="w-4 h-4" />
                <span>Digest Mismatch</span>
              </span>
            )}
          </div>
        </div>
      )}

      {tab === 'hmac' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Message / Webhook Payload
              </div>
              <textarea
                value={hmacMessage}
                onChange={(e) => setHmacMessage(e.target.value)}
                rows={5}
                spellCheck={false}
                className="w-full p-4 font-mono text-[13px] leading-relaxed bg-transparent text-zinc-900 focus:outline-none dark:text-zinc-100"
              />
            </div>

            <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 p-4 space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="hmac-secret-input"
                    className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Secret Key
                  </label>
                  <div className="inline-flex items-center p-0.5 rounded-md bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                    {(['utf8', 'hex'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setHmacKeyMode(m)}
                        className={`px-2 py-0.5 text-[11px] font-mono rounded ${
                          hmacKeyMode === m
                            ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {m.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  id="hmac-secret-input"
                  type="text"
                  value={hmacSecret}
                  onChange={(e) => setHmacSecret(e.target.value)}
                  spellCheck={false}
                  className="w-full rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="hmac-verify-input"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Expected Signature (Hex or Base64, optional)
                </label>
                <input
                  id="hmac-verify-input"
                  type="text"
                  value={hmacExpected}
                  onChange={(e) => setHmacExpected(e.target.value)}
                  spellCheck={false}
                  placeholder="Paste signature to verify in constant time…"
                  className="w-full rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-900 focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                />
                {hmacVerification === 'valid' && (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="w-4 h-4" />
                    <span>HMAC-SHA256 Verified</span>
                  </div>
                )}
                {hmacVerification === 'invalid' && (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-red-600 dark:text-red-400">
                    <ShieldAlert className="w-4 h-4" />
                    <span>Signature Mismatch</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 divide-y divide-zinc-100 dark:divide-zinc-800/70">
            {hmacResult.error ? (
              <div className="p-4 text-xs font-mono text-red-600 dark:text-red-400">
                {hmacResult.error}
              </div>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3">
                  <span className="w-32 shrink-0 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    HMAC-SHA256 (Hex)
                  </span>
                  <code className="flex-1 font-mono text-xs text-zinc-900 dark:text-zinc-100 break-all select-all">
                    {hmacResult.hex || '—'}
                  </code>
                  <CopyButton text={hmacResult.hex} size="xs" />
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3">
                  <span className="w-32 shrink-0 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    HMAC-SHA256 (Base64)
                  </span>
                  <code className="flex-1 font-mono text-xs text-zinc-900 dark:text-zinc-100 break-all select-all">
                    {hmacResult.base64 || '—'}
                  </code>
                  <CopyButton text={hmacResult.base64} size="xs" />
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {tab === 'secrets' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {/* Entropy-Scored Password / Passphrase Generator */}
          <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Passphrase & Password Generator
                </h3>
              </div>
              <div className="inline-flex items-center p-0.5 rounded-md bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => updatePwOpts({ mode: 'passphrase' })}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap ${
                    pwOpts.mode === 'passphrase'
                      ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  Passphrase
                </button>
                <button
                  type="button"
                  onClick={() => updatePwOpts({ mode: 'random' })}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap ${
                    pwOpts.mode === 'random'
                      ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  Random Chars
                </button>
              </div>
            </div>

            {/* Generated Value Display */}
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-4 space-y-3">
              <div className="font-mono text-base font-medium text-zinc-900 dark:text-zinc-100 break-all select-all leading-relaxed">
                {generatedSecret.value}
              </div>

              {/* Entropy Meter */}
              <div className="space-y-1.5">
                <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${
                      entropyInfo.label === 'Weak'
                        ? 'bg-red-600'
                        : entropyInfo.label === 'Fair'
                          ? 'bg-amber-500'
                          : 'bg-emerald-600'
                    }`}
                    style={{ width: `${Math.min(100, entropyInfo.barPercent)}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                  <span
                    className={
                      entropyInfo.label === 'Weak'
                        ? 'text-red-600 dark:text-red-400 font-semibold font-sans'
                        : entropyInfo.label === 'Fair'
                          ? 'text-amber-700 dark:text-amber-400 font-semibold font-sans'
                          : 'text-emerald-700 dark:text-emerald-400 font-semibold font-sans'
                    }
                  >
                    {entropyInfo.label} · {generatedSecret.entropyBits.toFixed(1)} bits
                  </span>
                  <span className="text-zinc-500 dark:text-zinc-400">
                    Est. crack (10B/s): {entropyInfo.crackTime}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => regenerateSecret()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Regenerate</span>
                </button>
                <CopyButton text={generatedSecret.value} />
              </div>
            </div>

            {/* Controls */}
            {pwOpts.mode === 'passphrase' ? (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between gap-4">
                  <label htmlFor="pw-words" className="font-medium text-zinc-700 dark:text-zinc-300">
                    Word Count ({pwOpts.wordCount})
                  </label>
                  <input
                    id="pw-words"
                    type="range"
                    min={3}
                    max={10}
                    value={pwOpts.wordCount}
                    onChange={(e) => updatePwOpts({ wordCount: Number(e.target.value) })}
                    className="w-44 accent-blue-600"
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">Separator</span>
                  <div className="inline-flex items-center gap-1">
                    {['-', '.', '_', ' '].map((sep) => (
                      <button
                        key={sep}
                        type="button"
                        onClick={() => updatePwOpts({ separator: sep })}
                        className={`px-2.5 py-1 font-mono rounded border ${
                          pwOpts.separator === sep
                            ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                            : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        {sep === ' ' ? 'space' : sep}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-zinc-700 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={pwOpts.capitalizeWords}
                      onChange={(e) => updatePwOpts({ capitalizeWords: e.target.checked })}
                      className="rounded accent-blue-600"
                    />
                    <span>Capitalize words</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer text-zinc-700 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={pwOpts.appendDigit}
                      onChange={(e) => updatePwOpts({ appendDigit: e.target.checked })}
                      className="rounded accent-blue-600"
                    />
                    <span>Append 2-digit number</span>
                  </label>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between gap-4">
                  <label htmlFor="pw-len" className="font-medium text-zinc-700 dark:text-zinc-300">
                    Length ({pwOpts.length} chars)
                  </label>
                  <input
                    id="pw-len"
                    type="range"
                    min={8}
                    max={64}
                    value={pwOpts.length}
                    onChange={(e) => updatePwOpts({ length: Number(e.target.value) })}
                    className="w-44 accent-blue-600"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  {(
                    [
                      ['lowercase', 'Lowercase (a–z)'],
                      ['uppercase', 'Uppercase (A–Z)'],
                      ['numbers', 'Digits (0–9)'],
                      ['symbols', 'Symbols (!@#$…)'],
                      ['excludeAmbiguous', 'Exclude 0/O/1/l/I'],
                    ] as const
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      className="inline-flex items-center gap-2 cursor-pointer text-zinc-700 dark:text-zinc-300"
                    >
                      <input
                        type="checkbox"
                        checked={pwOpts[key]}
                        onChange={(e) => updatePwOpts({ [key]: e.target.checked })}
                        className="rounded accent-blue-600"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* UUID v4 Bulk Generator */}
          <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Fingerprint className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  UUID v4 Generator (CSPRNG)
                </h3>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={uuidCount}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setUuidCount(n);
                    regenerateUuids(n);
                  }}
                  aria-label="UUID count"
                  className="rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs font-mono text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
                >
                  {[1, 5, 10, 25].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'UUID' : 'UUIDs'}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => regenerateUuids(uuidCount)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Generate</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-4">
                <label className="inline-flex items-center gap-2 cursor-pointer text-zinc-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={uuidUppercase}
                    onChange={(e) => setUuidUppercase(e.target.checked)}
                    className="rounded accent-blue-600"
                  />
                  <span>Uppercase</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer text-zinc-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={uuidCompact}
                    onChange={(e) => setUuidCompact(e.target.checked)}
                    className="rounded accent-blue-600"
                  />
                  <span>Strip hyphens</span>
                </label>
              </div>
              <CopyButton text={formattedUuids.join('\n')} label="Copy All" size="xs" />
            </div>

            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800/70 max-h-[340px] overflow-y-auto">
              {formattedUuids.map((id, idx) => (
                <div
                  key={`${id}-${idx}`}
                  className="flex items-center justify-between gap-2 px-3.5 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                >
                  <code className="font-mono text-xs tabular-nums text-zinc-900 dark:text-zinc-100 select-all">
                    {id}
                  </code>
                  <CopyButton text={id} size="xs" />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
