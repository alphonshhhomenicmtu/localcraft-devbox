import { describe, expect, it } from 'vitest';
import { detectReDoSRisk, normalizeFlags, runRegex } from '../src/utils/regexEngine';
import { REGEX_PRESETS } from '../src/utils/regexPresets';

describe('runRegex', () => {
  it('captures numbered and named groups', () => {
    const res = runRegex('(?<user>\\w+)@(\\w+)\\.dev', 'g', 'a@x.dev, bob@yz.dev', '$<user> at $2');
    expect(res.error).toBeNull();
    expect(res.matches.map((m) => m.value)).toEqual(['a@x.dev', 'bob@yz.dev']);
    expect(res.matches[1]).toMatchObject({ start: 9, end: 19, groups: ['bob', 'yz'], namedGroups: { user: 'bob' } });
    expect(res.replaced).toBe('a at x, bob at yz');
  });

  it('returns only the first match without the g flag', () => {
    expect(runRegex('\\d', '', 'a1b2', 'X')).toMatchObject({ matches: [{ value: '1' }], replaced: 'aXb2' });
  });

  it('terminates on zero-length matches', () => {
    const res = runRegex('x*', 'g', 'abc', '-');
    expect(res.matches).toHaveLength(4);
    expect(res.replaced).toBe('-a-b-c-');
  });

  it('does not split surrogate pairs on empty matches in unicode mode', () => {
    const res = runRegex('(?:)', 'gu', '😀😀', '|');
    expect(res.matches.map((m) => m.start)).toEqual([0, 2, 4]);
    expect(res.replaced).toBe('|😀|😀|');
  });

  it('caps runaway match counts', () => {
    const res = runRegex('.', 'g', 'a'.repeat(1000), '', 500);
    expect(res.matches).toHaveLength(500);
    expect(res.truncated).toBe(true);
  });

  it('reports syntax errors instead of throwing', () => {
    expect(runRegex('(unclosed', 'g', 'x', '').error).toMatch(/Invalid regular expression/);
  });

  it('ignores junk and duplicate flags from share links', () => {
    expect(normalizeFlags('ggizq')).toBe('gi');
    expect(runRegex('a', 'gg!', 'aa', 'b').replaced).toBe('bb');
  });

  it('runs every built-in preset against its sample', () => {
    for (const preset of REGEX_PRESETS) {
      const res = runRegex(preset.pattern, preset.flags, preset.sample, preset.replacement);
      expect(res.error, preset.id).toBeNull();
      expect(res.matches.length, preset.id).toBeGreaterThan(0);
    }
  });

  it('IPv4 preset rejects out-of-range octets', () => {
    const ipv4 = REGEX_PRESETS.find((p) => p.id === 'ipv4')!;
    const res = runRegex(ipv4.pattern, 'g', '10.0.4.25 999.12.0.1 256.1.1.1', '');
    expect(res.matches.map((m) => m.value)).toEqual(['10.0.4.25']);
  });
});

describe('ReDoS guard', () => {
  it.each([
    '(a+)+$',
    '^(\\w+\\s?)*$',
    '(x+x+)+y',
    '(?:[a-z]+)*@',
    '(.*a){2,}',
    '(a|aa)*b',
    '(?<n>\\d+)+',
    '((ab)*)+c',
  ])('flags catastrophic pattern %s', (pattern) => {
    expect(detectReDoSRisk(pattern).risky).toBe(true);
  });

  it.each([
    '\\d{4}-\\d{2}-\\d{2}',
    '[a-z]+(?:\\.[a-z]+)*',
    '(?:\\w+-)+\\w+',
    '(ab|cd)+',
    '\\(a+\\)+',
    '[(a+)+]',
    '(a+)?',
  ])('allows linear pattern %s', (pattern) => {
    expect(detectReDoSRisk(pattern).risky).toBe(false);
  });

  it('allows every built-in preset', () => {
    for (const preset of REGEX_PRESETS) {
      expect(detectReDoSRisk(preset.pattern).risky, preset.id).toBe(false);
    }
  });

  it('flags the pattern that really hangs, and the safe rewrite runs fast', () => {
    expect(detectReDoSRisk('^(a+)+$').risky).toBe(true);
    const t0 = performance.now();
    runRegex('^a+$', '', `${'a'.repeat(50_000)}!`, '');
    expect(performance.now() - t0).toBeLessThan(250);
  });
});
