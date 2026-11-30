import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Download,
  FileCode2,
  Minimize2,
  SortAsc,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CopyButton } from '../components/CopyButton';
import {
  DataFormat,
  detectFormat,
  diffSchemas,
  formatPreviewValue,
  formatStructuredData,
  escapeMdCell,
  inspectDataStats,
  toDataFormat,
  parseStructuredData,
} from '../utils/dataFormats';
import { downloadTextFile, formatBytes } from '../utils/presetUrl';

const SAMPLE_JSON = JSON.stringify(
  {
    service: 'billing-ledger',
    version: '2.4.1',
    region: 'eu-central-1',
    features: {
      invoicing: true,
      vatAutoCalc: true,
      retryScheduleHours: [1, 6, 24],
    },
    tiers: [
      { id: 'starter', monthlyUsd: 29, seats: 5, sso: false },
      { id: 'growth', monthlyUsd: 99, seats: 25, sso: true },
      { id: 'scale', monthlyUsd: 299, seats: 100, sso: true },
    ],
  },
  null,
  2
);

const SAMPLE_DIFF_RIGHT = JSON.stringify(
  {
    service: 'billing-ledger',
    version: '2.5.0',
    region: 'eu-central-1',
    features: {
      invoicing: true,
      vatAutoCalc: true,
      prorationMode: 'exact_seconds',
      retryScheduleHours: [1, 4, 24],
    },
    tiers: [
      { id: 'starter', monthlyUsd: 35, seats: 5, sso: false },
      { id: 'growth', monthlyUsd: 99, seats: 30, sso: true },
      { id: 'enterprise', monthlyUsd: 599, seats: 500, sso: true },
    ],
  },
  null,
  2
);

const SAMPLE_CSV = `id,plan,monthly_usd,seats,sso,active
starter,Starter,29,5,false,true
growth,Growth,99,25,true,true
scale,Scale,299,100,true,true`;

interface DataFormatterToolProps {
  initialSubTab?: string;
  initialPreset?: Record<string, unknown>;
  onExportStateChange?: (state: { subTab: string; data: Record<string, unknown> }) => void;
}

export function DataFormatterTool({
  initialSubTab,
  initialPreset,
  onExportStateChange,
}: DataFormatterToolProps) {
  const [mode, setMode] = useState<'format' | 'diff'>(
    initialSubTab === 'diff' ? 'diff' : 'format'
  );
  const [inputFormat, setInputFormat] = useState<DataFormat>(toDataFormat(initialPreset?.inputFormat));
  const [outputFormat, setOutputFormat] = useState<DataFormat>(toDataFormat(initialPreset?.outputFormat));
  const [rawInput, setRawInput] = useState<string>(
    typeof initialPreset?.rawInput === 'string' ? initialPreset.rawInput : SAMPLE_JSON
  );
  const [indent, setIndent] = useState<2 | 4>(2);
  const [minify, setMinify] = useState(false);
  const [sortKeys, setSortKeys] = useState(false);

  // Diff state
  const [diffFormat, setDiffFormat] = useState<DataFormat>(toDataFormat(initialPreset?.diffFormat));
  const [diffLeft, setDiffLeft] = useState<string>(
    typeof initialPreset?.diffLeft === 'string' ? initialPreset.diffLeft : SAMPLE_JSON
  );
  const [diffRight, setDiffRight] = useState<string>(
    typeof initialPreset?.diffRight === 'string' ? initialPreset.diffRight : SAMPLE_DIFF_RIGHT
  );
  const [diffFilter, setDiffFilter] = useState<'changes' | 'all' | 'added' | 'removed' | 'changed'>('changes');

  useEffect(() => {
    if (initialSubTab === 'diff' || initialSubTab === 'format') {
      setMode(initialSubTab);
    }
  }, [initialSubTab]);

  useEffect(() => {
    onExportStateChange?.({
      subTab: mode,
      data:
        mode === 'format'
          ? { inputFormat, outputFormat, rawInput: rawInput.slice(0, 2400) }
          : { diffFormat, diffLeft: diffLeft.slice(0, 1200), diffRight: diffRight.slice(0, 1200) },
    });
  }, [mode, inputFormat, outputFormat, rawInput, diffFormat, diffLeft, diffRight, onExportStateChange]);

  const formatResult = useMemo(() => {
    if (!rawInput.trim()) {
      return { output: '', parsed: undefined, error: null, stats: inspectDataStats('') };
    }
    try {
      const parsed = parseStructuredData(rawInput, inputFormat);
      const output = formatStructuredData(parsed, outputFormat, { indent, minify, sortKeys });
      const stats = inspectDataStats(output, parsed);
      return { output, parsed, error: null, stats };
    } catch (err) {
      return {
        output: '',
        parsed: undefined,
        error: err instanceof Error ? err.message : 'Unable to parse input.',
        stats: inspectDataStats(rawInput),
      };
    }
  }, [rawInput, inputFormat, outputFormat, indent, minify, sortKeys]);

  const inputByteSize = useMemo(() => new Blob([rawInput]).size, [rawInput]);

  const diffResult = useMemo(() => {
    if (!diffLeft.trim() || !diffRight.trim()) {
      return { entries: [], error: null };
    }
    try {
      const leftParsed = parseStructuredData(diffLeft, diffFormat);
      const rightParsed = parseStructuredData(diffRight, diffFormat);
      const entries = diffSchemas(leftParsed, rightParsed);
      return { entries, error: null };
    } catch (err) {
      return {
        entries: [],
        error: err instanceof Error ? err.message : 'Could not parse one of the documents.',
      };
    }
  }, [diffLeft, diffRight, diffFormat]);

  const diffCounts = useMemo(() => {
    let added = 0;
    let removed = 0;
    let changed = 0;
    let unchanged = 0;
    diffResult.entries.forEach((e) => {
      if (e.status === 'added') added++;
      else if (e.status === 'removed') removed++;
      else if (e.status === 'changed') changed++;
      else unchanged++;
    });
    return { added, removed, changed, unchanged, totalChanges: added + removed + changed };
  }, [diffResult.entries]);

  const visibleDiffs = useMemo(() => {
    return diffResult.entries.filter((e) => {
      if (diffFilter === 'all') return true;
      if (diffFilter === 'changes') return e.status !== 'unchanged';
      return e.status === diffFilter;
    });
  }, [diffResult.entries, diffFilter]);

  const diffMarkdownSummary = useMemo(() => {
    const changedRows = diffResult.entries.filter((e) => e.status !== 'unchanged');
    if (!changedRows.length) return 'No schema differences detected.';
    const lines = [
      '| Status | Path | Previous | Updated |',
      '| --- | --- | --- | --- |',
      ...changedRows.map(
        (r) =>
          `| ${r.status.toUpperCase()} | \`${escapeMdCell(r.path)}\` | \`${escapeMdCell(formatPreviewValue(r.oldValue))}\` | \`${escapeMdCell(formatPreviewValue(r.newValue))}\` |`
      ),
    ];
    return lines.join('\n');
  }, [diffResult.entries]);

  const handleLoadSample = (target: DataFormat) => {
    setInputFormat(target);
    if (target === 'csv') {
      setRawInput(SAMPLE_CSV);
      setOutputFormat('json');
    } else if (target === 'yaml') {
      const parsed = JSON.parse(SAMPLE_JSON);
      setRawInput(formatStructuredData(parsed, 'yaml'));
      setOutputFormat('json');
    } else {
      setRawInput(SAMPLE_JSON);
      setOutputFormat('json');
    }
  };

  const handleAutoDetect = () => {
    const detected = detectFormat(rawInput);
    setInputFormat(detected);
  };

  const handleDownloadOutput = () => {
    if (!formatResult.output) return;
    const ext = outputFormat === 'yaml' ? 'yaml' : outputFormat === 'csv' ? 'csv' : 'json';
    const mime =
      outputFormat === 'json'
        ? 'application/json;charset=utf-8'
        : outputFormat === 'csv'
          ? 'text/csv;charset=utf-8'
          : 'text/yaml;charset=utf-8';
    downloadTextFile(`localcraft-output.${ext}`, formatResult.output, mime);
  };

  return (
    <div className="space-y-5">
      {/* Mode bar & quick context */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
          role="tablist"
          aria-label="Formatter mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'format'}
            onClick={() => setMode('format')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'format'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            Format & Convert
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'diff'}
            onClick={() => setMode('diff')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'diff'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            Schema Diff
          </button>
        </div>

        {mode === 'format' ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleLoadSample('json')}
              className="px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
            >
              Sample JSON
            </button>
            <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => handleLoadSample('csv')}
              className="px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
            >
              Sample CSV
            </button>
            <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => handleLoadSample('yaml')}
              className="px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
            >
              Sample YAML
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center p-0.5 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              {(['json', 'yaml', 'csv'] as DataFormat[]).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setDiffFormat(fmt)}
                  className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    diffFormat === fmt
                      ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                      : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {fmt.toUpperCase()}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                const tmp = diffLeft;
                setDiffLeft(diffRight);
                setDiffRight(tmp);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Swap</span>
            </button>
            <CopyButton text={diffMarkdownSummary} label="Copy Diff Table" />
          </div>
        )}
      </div>

      {mode === 'format' ? (
        <>
          {/* Conversion & Inspector Toolbar */}
          <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Input</span>
                <div className="inline-flex items-center p-0.5 rounded-md bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                  {(['json', 'yaml', 'csv'] as DataFormat[]).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setInputFormat(fmt)}
                      className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                        inputFormat === fmt
                          ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                          : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                      }`}
                    >
                      {fmt.toUpperCase()}
                    </button>
                  ))}
                </div>

                <ArrowRight className="w-4 h-4 text-zinc-400 shrink-0" />

                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Output</span>
                <div className="inline-flex items-center p-0.5 rounded-md bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                  {(['json', 'yaml', 'csv'] as DataFormat[]).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setOutputFormat(fmt)}
                      className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                        outputFormat === fmt
                          ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                          : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                      }`}
                    >
                      {fmt.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleAutoDetect}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Detect</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMinify((m) => !m)}
                  disabled={outputFormat === 'csv'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 ${
                    minify
                      ? 'border-blue-600/40 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-950/50 dark:text-blue-300'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800'
                  }`}
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>{minify ? 'Minified' : 'Minify'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIndent((prev) => (prev === 2 ? 4 : 2))}
                  disabled={minify || outputFormat === 'csv'}
                  className="px-2.5 py-1.5 text-xs font-mono font-medium rounded-md border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  {indent} spaces
                </button>
                <button
                  type="button"
                  onClick={() => setSortKeys((s) => !s)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    sortKeys
                      ? 'border-blue-600/40 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-950/50 dark:text-blue-300'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800'
                  }`}
                >
                  <SortAsc className="w-3.5 h-3.5" />
                  <span>Sort Keys</span>
                </button>
              </div>
            </div>

            {/* Quiet unboxed structural metadata strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800/80 text-xs">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                {formatResult.error ? (
                  <span className="inline-flex items-center gap-1.5 text-red-600 dark:text-red-400 font-sans font-medium">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Parse error</span>
                  </span>
                ) : rawInput.trim() ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-sans font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Valid {inputFormat.toUpperCase()}</span>
                  </span>
                ) : (
                  <span className="font-sans">Ready</span>
                )}
                <span aria-hidden="true">·</span>
                <span>In {formatBytes(inputByteSize)}</span>
                <span aria-hidden="true">·</span>
                <span>Out {formatBytes(formatResult.stats.bytes)}</span>
                <span aria-hidden="true">·</span>
                <span>Depth {formatResult.stats.maxDepth}</span>
                <span aria-hidden="true">·</span>
                <span>{formatResult.stats.keyCount} keys</span>
                <span aria-hidden="true">·</span>
                <span>{formatResult.stats.lines} lines</span>
              </div>

              <div className="flex items-center gap-2">
                <CopyButton text={formatResult.output} disabled={!formatResult.output} />
                <button
                  type="button"
                  onClick={handleDownloadOutput}
                  disabled={!formatResult.output}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download .{outputFormat}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Two-column Editor / Output Split */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
            <div className="flex flex-col rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900">
                <div className="flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <FileCode2 className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Source ({inputFormat.toUpperCase()})</span>
                </div>
                <button
                  type="button"
                  onClick={() => setRawInput('')}
                  disabled={!rawInput}
                  className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200 disabled:opacity-30"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              </div>
              <textarea
                value={rawInput}
                onChange={(e) => setRawInput(e.target.value)}
                spellCheck={false}
                placeholder={`Paste raw ${inputFormat.toUpperCase()} here…`}
                aria-label="Source structured data input"
                className="w-full min-h-[380px] flex-1 resize-y p-4 font-mono text-[13px] leading-relaxed bg-transparent text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-600"
              />
            </div>

            <div className="flex flex-col rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Formatted Output ({outputFormat.toUpperCase()})
                </span>
                <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                  {formatResult.stats.chars.toLocaleString()} chars
                </span>
              </div>
              {formatResult.error ? (
                <div className="p-5 flex-1 flex flex-col justify-center">
                  <div className="rounded-lg border border-red-200 bg-red-50/80 dark:border-red-900/60 dark:bg-red-950/30 p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-300">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>Invalid {inputFormat.toUpperCase()} Syntax</span>
                    </div>
                    <p className="font-mono text-xs text-red-700/90 dark:text-red-300/90 break-words">
                      {formatResult.error}
                    </p>
                  </div>
                </div>
              ) : (
                <pre className="w-full min-h-[380px] flex-1 overflow-auto p-4 font-mono text-[13px] leading-relaxed text-zinc-900 dark:text-zinc-100 select-all">
                  {formatResult.output || (
                    <span className="text-zinc-400 dark:text-zinc-600 select-none">
                      Formatted output appears here instantly…
                    </span>
                  )}
                </pre>
              )}
            </div>
          </div>
        </>
      ) : (
        /* Schema Diff Mode */
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="flex flex-col rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Original ({diffFormat.toUpperCase()})
                </span>
                <span className="font-mono text-xs tabular-nums text-zinc-400">
                  {formatBytes(new Blob([diffLeft]).size)}
                </span>
              </div>
              <textarea
                value={diffLeft}
                onChange={(e) => setDiffLeft(e.target.value)}
                spellCheck={false}
                aria-label="Original document for schema diff"
                className="w-full min-h-[240px] resize-y p-4 font-mono text-[13px] leading-relaxed bg-transparent text-zinc-900 focus:outline-none dark:text-zinc-100"
              />
            </div>

            <div className="flex flex-col rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Modified ({diffFormat.toUpperCase()})
                </span>
                <span className="font-mono text-xs tabular-nums text-zinc-400">
                  {formatBytes(new Blob([diffRight]).size)}
                </span>
              </div>
              <textarea
                value={diffRight}
                onChange={(e) => setDiffRight(e.target.value)}
                spellCheck={false}
                aria-label="Modified document for schema diff"
                className="w-full min-h-[240px] resize-y p-4 font-mono text-[13px] leading-relaxed bg-transparent text-zinc-900 focus:outline-none dark:text-zinc-100"
              />
            </div>
          </div>

          {/* Diff Summary & Structured Table */}
          <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums">
                <span className="font-sans font-semibold text-zinc-900 dark:text-zinc-100">
                  Schema Differences
                </span>
                <span className="text-emerald-700 dark:text-emerald-400">
                  +{diffCounts.added} added
                </span>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <span className="text-red-600 dark:text-red-400">
                  -{diffCounts.removed} removed
                </span>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <span className="text-amber-700 dark:text-amber-400">
                  ~{diffCounts.changed} changed
                </span>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <span className="text-zinc-500 dark:text-zinc-400">
                  {diffCounts.unchanged} unchanged
                </span>
              </div>

              <div className="inline-flex items-center p-0.5 rounded-md bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                {(
                  [
                    ['changes', 'Changes'],
                    ['added', 'Added'],
                    ['removed', 'Removed'],
                    ['changed', 'Changed'],
                    ['all', 'All'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setDiffFilter(key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      diffFilter === key
                        ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                        : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {diffResult.error ? (
              <div className="p-4 text-xs font-mono text-red-600 dark:text-red-400 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{diffResult.error}</span>
              </div>
            ) : visibleDiffs.length === 0 ? (
              <div className="px-4 py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
                {diffCounts.totalChanges === 0
                  ? 'Documents are structurally identical.'
                  : 'No keys match the active filter.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      <th className="py-2.5 px-4 w-28">Status</th>
                      <th className="py-2.5 px-4">Key Path</th>
                      <th className="py-2.5 px-4">Original Value</th>
                      <th className="py-2.5 px-4">Modified Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 font-mono text-xs tabular-nums">
                    {visibleDiffs.map((entry) => {
                      const rowTint =
                        entry.status === 'added'
                          ? 'bg-emerald-50/40 dark:bg-emerald-950/20'
                          : entry.status === 'removed'
                            ? 'bg-red-50/40 dark:bg-red-950/20'
                            : entry.status === 'changed'
                              ? 'bg-amber-50/40 dark:bg-amber-950/20'
                              : '';
                      const statusText =
                        entry.status === 'added'
                          ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                          : entry.status === 'removed'
                            ? 'text-red-600 dark:text-red-400 font-semibold'
                            : entry.status === 'changed'
                              ? 'text-amber-700 dark:text-amber-400 font-semibold'
                              : 'text-zinc-400 dark:text-zinc-500';
                      const statusSymbol =
                        entry.status === 'added'
                          ? '+ Added'
                          : entry.status === 'removed'
                            ? '- Removed'
                            : entry.status === 'changed'
                              ? '~ Changed'
                              : '= Same';
                      return (
                        <tr key={entry.path} className={rowTint}>
                          <td className={`py-2.5 px-4 whitespace-nowrap font-sans ${statusText}`}>
                            {statusSymbol}
                          </td>
                          <td className="py-2.5 px-4 text-zinc-900 dark:text-zinc-100 break-all">
                            {entry.path}
                          </td>
                          <td className="py-2.5 px-4 text-zinc-600 dark:text-zinc-400 break-all">
                            {formatPreviewValue(entry.oldValue)}
                          </td>
                          <td className="py-2.5 px-4 text-zinc-900 dark:text-zinc-100 break-all">
                            {formatPreviewValue(entry.newValue)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
