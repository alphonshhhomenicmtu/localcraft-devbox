import { AlertCircle, BookOpen, CheckCircle2, Replace } from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { CopyButton } from '../components/CopyButton';

interface RegexPreset {
  id: string;
  label: string;
  pattern: string;
  flags: string;
  sample: string;
  replacement: string;
}

const REGEX_PRESETS: RegexPreset[] = [
  {
    id: 'email',
    label: 'Email',
    pattern: '(?<user>[a-zA-Z0-9._%+-]+)@(?<domain>[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})',
    flags: 'g',
    sample:
      'Primary billing: invoices@localcraft.dev\nSupport alias: ops+alerts@eu.cloud-node.io\nInvalid test: not-an-email@localhost',
    replacement: '$<user> [at] $<domain>',
  },
  {
    id: 'iso-date',
    label: 'ISO Date',
    pattern: '(?<year>\\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>0[1-9]|[12]\\d|3[01])(?:T(?<time>\\d{2}:\\d{2}:\\d{2})(?<tz>Z|[+-]\\d{2}:\\d{2})?)?',
    flags: 'g',
    sample:
      'Deployed 2026-11-30T09:15:42Z from build #418\nNext audit scheduled for 2027-02-14\nRollback window closed at 2026-11-29T22:00:00-08:00',
    replacement: '$<month>/$<day>/$<year>',
  },
  {
    id: 'semver',
    label: 'SemVer',
    pattern: '\\bv?(?<major>0|[1-9]\\d*)\\.(?<minor>0|[1-9]\\d*)\\.(?<patch>0|[1-9]\\d*)(?:-(?<pre>[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*))?',
    flags: 'g',
    sample:
      'Packages: react@19.0.1, vite@8.3.0-rc.2, engine v2.14.0-alpha.1, legacy 01.2.3',
    replacement: 'v$<major>.$<minor>.$<patch>',
  },
  {
    id: 'ipv4',
    label: 'IPv4',
    pattern: '\\b(?:(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\b',
    flags: 'g',
    sample:
      'Allowed ingress: 10.0.4.25, 192.168.1.104, 172.16.254.1\nRejected malformed: 999.12.0.1 and 256.1.1.1',
    replacement: '[REDACTED_IP]',
  },
  {
    id: 'evm',
    label: 'EVM Address',
    pattern: '\\b0x[a-fA-F0-9]{40}\\b',
    flags: 'g',
    sample:
      'Treasury: 0x71C7656EC7ab88b098defB751B7401B5f6d8976F\nRouter:   0xdAC17F958D2ee523a2206206994597C13D831ec7\nShort:    0x1234567890abcdef',
    replacement: 'evm:$&',
  },
  {
    id: 'url',
    label: 'URL',
    pattern: '(?<proto>https?):\\/\\/(?<host>[\\w.-]+(?:\\.[a-zA-Z]{2,})+)(?<path>\\/[^\\s?#]*)?(?:\\?(?<query>[^\\s#]*))?',
    flags: 'gi',
    sample:
      'Docs: https://docs.localcraft.dev/tools/regex?mode=live\nStatus: http://status.internal.io/v2/health\nPlain text without scheme: example.com/test',
    replacement: '$<host>$<path>',
  },
];

const FLAG_DEFS: Array<{ flag: string; name: string; desc: string }> = [
  { flag: 'g', name: 'Global', desc: 'Find all matches rather than stopping after the first' },
  { flag: 'i', name: 'Case-insensitive', desc: 'Ignore uppercase/lowercase differences' },
  { flag: 'm', name: 'Multiline', desc: '^ and $ match start/end of each line' },
  { flag: 's', name: 'DotAll', desc: 'Dot (.) matches newline characters' },
  { flag: 'u', name: 'Unicode', desc: 'Enable full Unicode code point matching' },
];

const CHEATSHEET_ITEMS: Array<{ group: string; entries: Array<{ token: string; desc: string }> }> = [
  {
    group: 'Character Classes',
    entries: [
      { token: '\\d', desc: 'Digit [0-9]' },
      { token: '\\w', desc: 'Word char [A-Za-z0-9_]' },
      { token: '\\s', desc: 'Whitespace' },
      { token: '[a-z]', desc: 'Character range' },
      { token: '[^0-9]', desc: 'Negated class' },
    ],
  },
  {
    group: 'Quantifiers',
    entries: [
      { token: '+', desc: '1 or more' },
      { token: '*', desc: '0 or more' },
      { token: '?', desc: '0 or 1 (optional)' },
      { token: '{2,4}', desc: 'Between 2 and 4' },
      { token: '+?', desc: 'Lazy (non-greedy)' },
    ],
  },
  {
    group: 'Anchors & Boundaries',
    entries: [
      { token: '^', desc: 'Start of string/line' },
      { token: '$', desc: 'End of string/line' },
      { token: '\\b', desc: 'Word boundary' },
      { token: '(?=...)', desc: 'Positive lookahead' },
      { token: '(?!...)', desc: 'Negative lookahead' },
    ],
  },
  {
    group: 'Groups & Replace',
    entries: [
      { token: '(...)', desc: 'Capturing group' },
      { token: '(?:...)', desc: 'Non-capturing group' },
      { token: '(?<name>...)', desc: 'Named capture group' },
      { token: '$1 / $&', desc: 'Group 1 / Full match' },
      { token: '$<name>', desc: 'Named group in replace' },
    ],
  },
];

interface MatchRecord {
  index: number;
  start: number;
  end: number;
  value: string;
  groups: string[];
  namedGroups: Record<string, string | undefined>;
}

interface RegexLabToolProps {
  initialPreset?: Record<string, unknown>;
  onExportStateChange?: (state: { subTab: string; data: Record<string, unknown> }) => void;
}

export function RegexLabTool({ initialPreset, onExportStateChange }: RegexLabToolProps) {
  const [pattern, setPattern] = useState<string>(
    typeof initialPreset?.pattern === 'string' ? initialPreset.pattern : REGEX_PRESETS[0].pattern
  );
  const [flags, setFlags] = useState<string>(
    typeof initialPreset?.flags === 'string' ? initialPreset.flags : REGEX_PRESETS[0].flags
  );
  const [testText, setTestText] = useState<string>(
    typeof initialPreset?.testText === 'string' ? initialPreset.testText : REGEX_PRESETS[0].sample
  );
  const [replacement, setReplacement] = useState<string>(
    typeof initialPreset?.replacement === 'string'
      ? initialPreset.replacement
      : REGEX_PRESETS[0].replacement
  );
  const [showCheatsheet, setShowCheatsheet] = useState<boolean>(false);

  useEffect(() => {
    onExportStateChange?.({
      subTab: 'lab',
      data: {
        pattern: pattern.slice(0, 500),
        flags,
        testText: testText.slice(0, 1000),
        replacement: replacement.slice(0, 300),
      },
    });
  }, [pattern, flags, testText, replacement, onExportStateChange]);

  const toggleFlag = (flag: string) => {
    setFlags((prev) => (prev.includes(flag) ? prev.replace(flag, '') : prev + flag));
  };

  const applyPreset = (preset: RegexPreset) => {
    setPattern(preset.pattern);
    setFlags(preset.flags);
    setTestText(preset.sample);
    setReplacement(preset.replacement);
  };

  const evalResult = useMemo(() => {
    if (!pattern) {
      return {
        error: null,
        matches: [] as MatchRecord[],
        replaced: testText,
        truncated: false,
      };
    }
    try {
      const rx = new RegExp(pattern, flags);
      const matches: MatchRecord[] = [];
      let truncated = false;
      const MAX_MATCHES = 500;

      if (flags.includes('g')) {
        let m: RegExpExecArray | null;
        while ((m = rx.exec(testText)) !== null) {
          matches.push({
            index: matches.length + 1,
            start: m.index,
            end: m.index + m[0].length,
            value: m[0],
            groups: m.slice(1).map((g) => (g === undefined ? '' : g)),
            namedGroups: m.groups ? { ...m.groups } : {},
          });
          if (m[0].length === 0) {
            rx.lastIndex++;
          }
          if (matches.length >= MAX_MATCHES) {
            truncated = true;
            break;
          }
        }
      } else {
        const m = rx.exec(testText);
        if (m) {
          matches.push({
            index: 1,
            start: m.index,
            end: m.index + m[0].length,
            value: m[0],
            groups: m.slice(1).map((g) => (g === undefined ? '' : g)),
            namedGroups: m.groups ? { ...m.groups } : {},
          });
        }
      }

      const replaceRx = new RegExp(pattern, flags);
      const replaced = testText.replace(replaceRx, replacement);
      return { error: null, matches, replaced, truncated };
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : 'Invalid regular expression.',
        matches: [] as MatchRecord[],
        replaced: testText,
        truncated: false,
      };
    }
  }, [pattern, flags, testText, replacement]);

  // Build highlighted segments for real-time match preview
  const highlightedSegments = useMemo(() => {
    if (!evalResult.matches.length || evalResult.error) {
      return [{ text: testText, matchIndex: -1 }];
    }
    const segs: Array<{ text: string; matchIndex: number }> = [];
    let cursor = 0;
    for (const m of evalResult.matches) {
      if (m.start < cursor) continue;
      if (m.start > cursor) {
        segs.push({ text: testText.slice(cursor, m.start), matchIndex: -1 });
      }
      segs.push({ text: testText.slice(m.start, m.end), matchIndex: m.index });
      cursor = m.end;
    }
    if (cursor < testText.length) {
      segs.push({ text: testText.slice(cursor), matchIndex: -1 });
    }
    return segs;
  }, [testText, evalResult.matches, evalResult.error]);

  const maxGroupCount = useMemo(
    () => evalResult.matches.reduce((max, m) => Math.max(max, m.groups.length), 0),
    [evalResult.matches]
  );

  return (
    <div className="space-y-5">
      {/* Presets & Cheatsheet Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mr-1">Presets</span>
          {REGEX_PRESETS.map((preset) => {
            const isActive = pattern === preset.pattern;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'border-blue-600/40 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-950/50 dark:text-blue-300'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setShowCheatsheet((s) => !s)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
            showCheatsheet
              ? 'border-blue-600/40 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-950/50 dark:text-blue-300'
              : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>{showCheatsheet ? 'Hide Cheatsheet' : 'Regex Cheatsheet'}</span>
        </button>
      </div>

      {/* Pattern Input + Flags */}
      <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1 flex items-center rounded-md border border-zinc-200 bg-zinc-50 focus-within:border-blue-500 dark:border-zinc-800 dark:bg-zinc-950 px-3">
            <span className="font-mono text-sm text-zinc-400 select-none">/</span>
            <input
              type="text"
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              spellCheck={false}
              placeholder="Enter regular expression…"
              aria-label="Regular expression pattern"
              className="w-full py-2 px-1.5 bg-transparent font-mono text-sm text-zinc-900 focus:outline-none dark:text-zinc-100"
            />
            <span className="font-mono text-sm text-zinc-400 select-none">/{flags}</span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="inline-flex items-center p-0.5 rounded-md bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
              {FLAG_DEFS.map((f) => {
                const active = flags.includes(f.flag);
                return (
                  <button
                    key={f.flag}
                    type="button"
                    title={`${f.name}: ${f.desc}`}
                    onClick={() => toggleFlag(f.flag)}
                    className={`w-7 h-7 flex items-center justify-center font-mono text-xs font-semibold rounded transition-colors ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                    }`}
                  >
                    {f.flag}
                  </button>
                );
              })}
            </div>
            <CopyButton text={`/${pattern}/${flags}`} label="Copy Regex" />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {evalResult.error ? (
            <div className="flex items-center gap-1.5 text-red-600 dark:text-red-400 font-mono">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{evalResult.error}</span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
              <span className="inline-flex items-center gap-1.5 font-sans font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {evalResult.matches.length}{' '}
                  {evalResult.matches.length === 1 ? 'match' : 'matches'}
                  {evalResult.truncated ? ' (capped at 500)' : ''}
                </span>
              </span>
              <span>·</span>
              <span>{maxGroupCount} capture groups</span>
              <span>·</span>
              <span>Flags: {flags || 'none'}</span>
            </div>
          )}
        </div>
      </div>

      {/* Collapsible Click-to-Insert Cheatsheet */}
      {showCheatsheet && (
        <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Quick Reference (click any token to append to pattern)
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {CHEATSHEET_ITEMS.map((section) => (
              <div key={section.group} className="space-y-1.5">
                <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 pb-1 border-b border-zinc-100 dark:border-zinc-800">
                  {section.group}
                </div>
                <div className="space-y-1">
                  {section.entries.map((item) => (
                    <button
                      key={item.token}
                      type="button"
                      onClick={() => setPattern((p) => p + item.token)}
                      className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                    >
                      <code className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400">
                        {item.token}
                      </code>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        {item.desc}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Test String Input + Live Highlighted Match Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <div className="flex flex-col rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900">
            <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Test String
            </span>
            <span className="font-mono text-xs tabular-nums text-zinc-400">
              {testText.length} chars
            </span>
          </div>
          <textarea
            value={testText}
            onChange={(e) => setTestText(e.target.value)}
            rows={7}
            spellCheck={false}
            placeholder="Paste sample text to test matches…"
            className="w-full flex-1 p-4 font-mono text-[13px] leading-relaxed bg-transparent text-zinc-900 focus:outline-none dark:text-zinc-100"
          />
        </div>

        <div className="flex flex-col rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900">
            <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Highlighted Matches
            </span>
            <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
              {evalResult.matches.length} found
            </span>
          </div>
          <div className="p-4 flex-1 font-mono text-[13px] leading-relaxed whitespace-pre-wrap break-words text-zinc-800 dark:text-zinc-200 overflow-auto">
            {highlightedSegments.map((seg, i) =>
              seg.matchIndex === -1 ? (
                <Fragment key={i}>{seg.text}</Fragment>
              ) : (
                <mark
                  key={i}
                  title={`Match #${seg.matchIndex}`}
                  className={`rounded-xs px-0.5 ${
                    seg.matchIndex % 2 === 1
                      ? 'bg-blue-500/20 text-blue-950 ring-1 ring-blue-500/40 dark:bg-blue-500/30 dark:text-blue-100'
                      : 'bg-emerald-500/20 text-emerald-950 ring-1 ring-emerald-500/40 dark:bg-emerald-500/30 dark:text-emerald-100'
                  }`}
                >
                  {seg.text || '∅'}
                </mark>
              )
            )}
          </div>
        </div>
      </div>

      {/* Replace Preview */}
      <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900">
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
            <Replace className="w-3.5 h-3.5 text-zinc-400" />
            <span>Replace Preview</span>
          </div>
          <div className="flex items-center gap-2 flex-1 max-w-md">
            <input
              type="text"
              value={replacement}
              onChange={(e) => setReplacement(e.target.value)}
              spellCheck={false}
              placeholder="Replacement template (e.g. $1, $&, $<name>)"
              aria-label="Replacement template"
              className="w-full rounded-md border border-zinc-200 bg-white px-2.5 py-1 font-mono text-xs text-zinc-900 focus:border-blue-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            <CopyButton text={evalResult.replaced} size="xs" />
          </div>
        </div>
        <pre className="p-4 font-mono text-[13px] leading-relaxed whitespace-pre-wrap break-words text-zinc-800 dark:text-zinc-200 overflow-x-auto">
          {evalResult.replaced}
        </pre>
      </div>

      {/* Capture Group Table */}
      <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 overflow-hidden">
        <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
          Match & Capture Group Inspector
        </div>
        {evalResult.matches.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
            No matches found in the test string.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  <th className="py-2 px-4 w-16">#</th>
                  <th className="py-2 px-4 w-28">Range</th>
                  <th className="py-2 px-4">Full Match ($&amp;)</th>
                  <th className="py-2 px-4">Capture Groups</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 font-mono text-xs tabular-nums">
                {evalResult.matches.map((m) => {
                  const namedKeys = Object.keys(m.namedGroups);
                  return (
                    <tr key={`${m.index}-${m.start}`}>
                      <td className="py-2.5 px-4 text-zinc-500 dark:text-zinc-400">{m.index}</td>
                      <td className="py-2.5 px-4 text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                        {m.start}–{m.end}
                      </td>
                      <td className="py-2.5 px-4 text-zinc-900 dark:text-zinc-100 font-medium break-all">
                        {m.value || '""'}
                      </td>
                      <td className="py-2.5 px-4 text-zinc-700 dark:text-zinc-300">
                        {namedKeys.length > 0 ? (
                          <div className="flex flex-wrap gap-x-4 gap-y-1">
                            {namedKeys.map((k) => (
                              <span key={k}>
                                <span className="text-zinc-400 dark:text-zinc-500">{k}=</span>
                                <span className="text-blue-700 dark:text-blue-400">
                                  {m.namedGroups[k] ?? 'undefined'}
                                </span>
                              </span>
                            ))}
                          </div>
                        ) : m.groups.length > 0 ? (
                          <div className="flex flex-wrap gap-x-4 gap-y-1">
                            {m.groups.map((g, gi) => (
                              <span key={gi}>
                                <span className="text-zinc-400 dark:text-zinc-500">${gi + 1}=</span>
                                <span className="text-blue-700 dark:text-blue-400">{g || '""'}</span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-zinc-400 dark:text-zinc-600 font-sans">No groups</span>
                        )}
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
  );
}
