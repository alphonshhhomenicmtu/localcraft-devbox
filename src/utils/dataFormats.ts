import * as yaml from 'js-yaml';

export type DataFormat = 'json' | 'yaml' | 'csv';

export interface DataStats {
  bytes: number;
  chars: number;
  lines: number;
  maxDepth: number;
  keyCount: number;
  recordCount: number;
}

export interface DiffEntry {
  path: string;
  status: 'added' | 'removed' | 'changed' | 'unchanged';
  oldValue?: unknown;
  newValue?: unknown;
}

/**
 * RFC-4180 compliant CSV parser handling quoted fields, embedded commas, and escaped quotes.
 */
export function parseCsv(text: string): Record<string, unknown>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const input = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\n') {
        row.push(field);
        if (row.some((cell) => cell.trim() !== '')) {
          rows.push(row);
        }
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (inQuotes) {
    throw new Error('CSV has an unterminated quoted field (missing closing ").');
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) {
    rows.push(row);
  }

  if (rows.length === 0) return [];
  if (rows.length === 1) {
    throw new Error('CSV must include a header row and at least one data row.');
  }

  const headers = rows[0].map((h, idx) => h.trim() || `column_${idx + 1}`);
  return rows.slice(1).map((values) => {
    const obj: Record<string, unknown> = {};
    headers.forEach((header, idx) => {
      const raw = (values[idx] ?? '').trim();
      obj[header] = coerceCsvValue(raw);
    });
    return obj;
  });
}

function coerceCsvValue(raw: string): unknown {
  if (raw === '') return '';
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (raw === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(raw) && !/^0\d+/.test(raw)) {
    const n = Number(raw);
    if (Number.isFinite(n)) return n;
  }
  return raw;
}

function flattenObject(obj: unknown, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  if (obj === null || obj === undefined) {
    if (prefix) out[prefix] = '';
    return out;
  }
  if (typeof obj !== 'object') {
    out[prefix || 'value'] = String(obj);
    return out;
  }
  if (Array.isArray(obj)) {
    if (obj.every((item) => item === null || typeof item !== 'object')) {
      out[prefix || 'value'] = obj.map((v) => String(v ?? '')).join('; ');
    } else {
      out[prefix || 'value'] = JSON.stringify(obj);
    }
    return out;
  }
  const entries = Object.entries(obj as Record<string, unknown>);
  if (entries.length === 0 && prefix) {
    out[prefix] = '';
    return out;
  }
  for (const [k, v] of entries) {
    const nextKey = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      Object.assign(out, flattenObject(v, nextKey));
    } else if (Array.isArray(v)) {
      out[nextKey] = v.every((item) => item === null || typeof item !== 'object')
        ? v.map((item) => String(item ?? '')).join('; ')
        : JSON.stringify(v);
    } else {
      out[nextKey] = v === null || v === undefined ? '' : String(v);
    }
  }
  return out;
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function serializeToCsv(data: unknown): string {
  const rowsInput = Array.isArray(data) ? data : [data];
  if (rowsInput.length === 0) return '';

  const flattened = rowsInput.map((item) => flattenObject(item));
  const headerSet = new Set<string>();
  flattened.forEach((row) => Object.keys(row).forEach((k) => headerSet.add(k)));
  const headers = Array.from(headerSet);

  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...flattened.map((row) => headers.map((h) => escapeCsvCell(row[h] ?? '')).join(',')),
  ];
  return lines.join('\n');
}

const DATA_FORMATS: readonly DataFormat[] = ['json', 'yaml', 'csv'];

/** Coerces an untrusted value (e.g. from a share link) to a supported format. */
export function toDataFormat(value: unknown, fallback: DataFormat = 'json'): DataFormat {
  return DATA_FORMATS.includes(value as DataFormat) ? (value as DataFormat) : fallback;
}

/** Escapes characters that would break a Markdown table cell. */
export function escapeMdCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

export function detectFormat(input: string): DataFormat {
  const trimmed = input.trim();
  if (!trimmed) return 'json';
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      JSON.parse(trimmed);
      return 'json';
    } catch {
      // fall through
    }
  }
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length >= 2) {
    const firstCommas = (lines[0].match(/,/g) || []).length;
    const secondCommas = (lines[1].match(/,/g) || []).length;
    if (firstCommas >= 1 && firstCommas === secondCommas && !lines[0].includes(': ')) {
      return 'csv';
    }
  }
  return 'yaml';
}

export function parseStructuredData(input: string, format: DataFormat): unknown {
  const trimmed = input.trim();
  if (!trimmed) throw new Error('Input is empty.');
  if (format === 'json') {
    return JSON.parse(trimmed);
  }
  if (format === 'yaml') {
    const parsed = yaml.load(trimmed);
    if (parsed === undefined) throw new Error('YAML document is empty.');
    return parsed;
  }
  return parseCsv(trimmed);
}

export function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    Object.keys(value as Record<string, unknown>)
      .sort((a, b) => a.localeCompare(b))
      .forEach((key) => {
        sorted[key] = sortKeysDeep((value as Record<string, unknown>)[key]);
      });
    return sorted;
  }
  return value;
}

export function formatStructuredData(
  data: unknown,
  format: DataFormat,
  options: { indent?: number; minify?: boolean; sortKeys?: boolean } = {}
): string {
  const prepared = options.sortKeys ? sortKeysDeep(data) : data;
  if (format === 'json') {
    return options.minify ? JSON.stringify(prepared) : JSON.stringify(prepared, null, options.indent ?? 2);
  }
  if (format === 'yaml') {
    return yaml.dump(prepared, {
      indent: options.indent ?? 2,
      lineWidth: 100,
      noRefs: true,
      flowLevel: options.minify ? 0 : -1,
    });
  }
  return serializeToCsv(prepared);
}

export function inspectDataStats(rawText: string, parsedData?: unknown): DataStats {
  const bytes = new Blob([rawText]).size;
  const chars = rawText.length;
  const lines = rawText ? rawText.split(/\r?\n/).length : 0;

  let maxDepth = 0;
  let keyCount = 0;
  let recordCount = 0;

  if (parsedData !== undefined) {
    if (Array.isArray(parsedData)) {
      recordCount = parsedData.length;
    } else if (parsedData !== null && typeof parsedData === 'object') {
      recordCount = 1;
    }

    const walk = (node: unknown, depth: number) => {
      if (depth > maxDepth) maxDepth = depth;
      if (Array.isArray(node)) {
        node.forEach((item) => walk(item, depth + 1));
      } else if (node !== null && typeof node === 'object') {
        const entries = Object.entries(node as Record<string, unknown>);
        keyCount += entries.length;
        entries.forEach(([, val]) => walk(val, depth + 1));
      }
    };
    walk(parsedData, 0);
  }

  return { bytes, chars, lines, maxDepth, keyCount, recordCount };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

export function diffSchemas(left: unknown, right: unknown, path = '$'): DiffEntry[] {
  const diffs: DiffEntry[] = [];

  if (Object.is(left, right)) {
    diffs.push({ path, status: 'unchanged', oldValue: left, newValue: right });
    return diffs;
  }

  if (Array.isArray(left) && Array.isArray(right)) {
    const maxLen = Math.max(left.length, right.length);
    for (let i = 0; i < maxLen; i++) {
      const childPath = `${path}[${i}]`;
      if (i >= left.length) {
        diffs.push({ path: childPath, status: 'added', newValue: right[i] });
      } else if (i >= right.length) {
        diffs.push({ path: childPath, status: 'removed', oldValue: left[i] });
      } else {
        diffs.push(...diffSchemas(left[i], right[i], childPath));
      }
    }
    return diffs;
  }

  if (isPlainObject(left) && isPlainObject(right)) {
    const allKeys = Array.from(new Set([...Object.keys(left), ...Object.keys(right)]));
    for (const key of allKeys) {
      const childPath = /^[a-zA-Z_$][\w$]*$/.test(key) ? `${path}.${key}` : `${path}["${key}"]`;
      const inLeft = Object.prototype.hasOwnProperty.call(left, key);
      const inRight = Object.prototype.hasOwnProperty.call(right, key);
      if (!inLeft && inRight) {
        diffs.push({ path: childPath, status: 'added', newValue: right[key] });
      } else if (inLeft && !inRight) {
        diffs.push({ path: childPath, status: 'removed', oldValue: left[key] });
      } else {
        diffs.push(...diffSchemas(left[key], right[key], childPath));
      }
    }
    return diffs;
  }

  diffs.push({ path, status: 'changed', oldValue: left, newValue: right });
  return diffs;
}

export function formatPreviewValue(value: unknown): string {
  if (value === undefined) return '—';
  if (value === null) return 'null';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'object') {
    const s = JSON.stringify(value);
    return s.length > 72 ? `${s.slice(0, 69)}…` : s;
  }
  return String(value);
}
