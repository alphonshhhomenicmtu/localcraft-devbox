import { describe, expect, it } from 'vitest';
import {
  detectFormat,
  diffSchemas,
  escapeMdCell,
  formatStructuredData,
  inspectDataStats,
  parseCsv,
  parseStructuredData,
  serializeToCsv,
  toDataFormat,
} from '../src/utils/dataFormats';

const records = [
  { id: 'starter', plan: 'Starter, monthly', price: 29, sso: false, note: 'says "hi"' },
  { id: 'growth', plan: 'Growth', price: 99.5, sso: true, note: 'line one\nline two' },
  { id: 'scale', plan: 'Scale', price: 0, sso: null, note: '' },
];

describe('JSON <-> CSV', () => {
  it('round-trips flat records, including commas, quotes, newlines and typed cells', () => {
    // CSV has no null: null serializes to an empty cell and comes back as ''.
    const csv = serializeToCsv(records);
    expect(csv.split('\n')[0]).toBe('id,plan,price,sso,note');
    const back = parseCsv(csv);
    expect(back).toEqual([
      records[0],
      records[1],
      { ...records[2], sso: '' },
    ]);
  });

  it('flattens nested objects into dot-path headers', () => {
    const csv = serializeToCsv([{ a: { b: 1, c: { d: 'x' } }, tags: ['x', 'y'] }]);
    expect(csv).toBe('a.b,a.c.d,tags\n1,x,x; y');
  });

  it('keeps leading-zero codes as strings', () => {
    expect(parseCsv('zip,qty\n02134,7')).toEqual([{ zip: '02134', qty: 7 }]);
  });

  it('handles CRLF line endings and blank trailing lines', () => {
    expect(parseCsv('a,b\r\n1,2\r\n\r\n')).toEqual([{ a: 1, b: 2 }]);
  });

  it('rejects an unterminated quoted field instead of swallowing the rest of the file', () => {
    expect(() => parseCsv('a,b\n"open,2\n3,4')).toThrow(/unterminated/i);
  });

  it('converts JSON to YAML and back without loss', () => {
    const doc = { service: 'ledger', retry: [1, 6, 24], flags: { sso: true } };
    const yamlText = formatStructuredData(doc, 'yaml');
    expect(parseStructuredData(yamlText, 'yaml')).toEqual(doc);
  });

  it('sorts keys deeply when requested', () => {
    const out = formatStructuredData({ b: 1, a: { d: 1, c: 2 } }, 'json', { sortKeys: true, minify: true });
    expect(out).toBe('{"a":{"c":2,"d":1},"b":1}');
  });
});

describe('format detection & stats', () => {
  it('detects JSON, CSV and YAML', () => {
    expect(detectFormat('{"a":1}')).toBe('json');
    expect(detectFormat('a,b\n1,2')).toBe('csv');
    expect(detectFormat('a: 1\nb: 2')).toBe('yaml');
  });

  it('coerces unknown formats from share links to a safe default', () => {
    expect(toDataFormat('yaml')).toBe('yaml');
    expect(toDataFormat('xml')).toBe('json');
    expect(toDataFormat(undefined, 'csv')).toBe('csv');
  });

  it('counts keys, depth and records', () => {
    const stats = inspectDataStats('[]', [{ a: { b: 1 } }, { a: { b: 2 } }]);
    expect(stats).toMatchObject({ recordCount: 2, keyCount: 4, maxDepth: 3 });
  });
});

describe('schema diff', () => {
  it('reports added, removed and changed paths', () => {
    const left = { version: '2.4.1', tiers: [{ id: 'a', seats: 5 }], legacy: true, 'odd key': 1 };
    const right = { version: '2.5.0', tiers: [{ id: 'a', seats: 5 }, { id: 'b' }], region: 'eu', 'odd key': 2 };
    const changes = diffSchemas(left, right).filter((d) => d.status !== 'unchanged');
    expect(changes).toEqual([
      { path: '$.version', status: 'changed', oldValue: '2.4.1', newValue: '2.5.0' },
      { path: '$.tiers[1]', status: 'added', newValue: { id: 'b' } },
      { path: '$.legacy', status: 'removed', oldValue: true },
      { path: '$["odd key"]', status: 'changed', oldValue: 1, newValue: 2 },
      { path: '$.region', status: 'added', newValue: 'eu' },
    ]);
  });

  it('treats a type switch (object -> array) as a single change', () => {
    expect(diffSchemas({ a: { x: 1 } }, { a: [1] })).toEqual([
      { path: '$.a', status: 'changed', oldValue: { x: 1 }, newValue: [1] },
    ]);
  });

  it('escapes pipes and newlines for the Markdown summary table', () => {
    expect(escapeMdCell('"a|b"\nc')).toBe('"a\\|b" c');
  });
});
