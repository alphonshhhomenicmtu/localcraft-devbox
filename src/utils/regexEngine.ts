export interface MatchRecord {
  index: number;
  start: number;
  end: number;
  value: string;
  groups: string[];
  namedGroups: Record<string, string | undefined>;
}

export interface RegexRunResult {
  error: string | null;
  matches: MatchRecord[];
  replaced: string;
  truncated: boolean;
}

export interface ReDoSRisk {
  risky: boolean;
  reason: string | null;
}

const VALID_FLAGS = new Set(['d', 'g', 'i', 'm', 's', 'u', 'v', 'y']);

/** Drops unknown and duplicate flag characters so a pasted or shared flag string cannot throw. */
export function normalizeFlags(flags: string): string {
  const seen = new Set<string>();
  for (const ch of flags) {
    if (VALID_FLAGS.has(ch)) seen.add(ch);
  }
  // `u` and `v` are mutually exclusive; keep `u`.
  if (seen.has('u') && seen.has('v')) seen.delete('v');
  return Array.from(seen).join('');
}

/**
 * Reads a quantifier starting at `i`. Returns its length and whether it is
 * unbounded (`*`, `+`, `{n,}`), or null if there is no quantifier there.
 */
function readQuantifier(pattern: string, i: number): { length: number; unbounded: boolean; repeats: boolean } | null {
  const ch = pattern[i];
  if (ch === '*' || ch === '+') {
    const lazy = pattern[i + 1] === '?' ? 1 : 0;
    return { length: 1 + lazy, unbounded: true, repeats: true };
  }
  if (ch === '?') {
    const lazy = pattern[i + 1] === '?' ? 1 : 0;
    return { length: 1 + lazy, unbounded: false, repeats: false };
  }
  if (ch === '{') {
    const m = /^\{(\d+)(,(\d*))?\}\??/.exec(pattern.slice(i));
    if (!m) return null;
    const max = m[2] === undefined ? Number(m[1]) : m[3] === '' ? Infinity : Number(m[3]);
    return { length: m[0].length, unbounded: max === Infinity, repeats: max > 1 };
  }
  return null;
}

/** Splits a group body on top-level `|`, respecting escapes, classes and nested groups. */
function splitTopLevelAlternatives(body: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inClass = false;
  let current = '';
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '\\') {
      current += ch + (body[i + 1] ?? '');
      i++;
      continue;
    }
    if (inClass) {
      if (ch === ']') inClass = false;
    } else if (ch === '[') {
      inClass = true;
    } else if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
    } else if (ch === '|' && depth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  parts.push(current);
  return parts;
}

const SHORTHAND_ESCAPES = new Set(['d', 'D', 'w', 'W', 's', 'S', 'b', 'B', 'p', 'P', 'k']);

/**
 * Static heuristic for catastrophic backtracking, checked before a pattern
 * runs on the main thread (a frozen tab cannot be interrupted). It flags the
 * classic exponential shapes:
 *   - nested quantifiers with nothing to pin each iteration: (a+)+, (\w+\s?)*, (x+y?){2,}
 *   - repeated alternation whose branches overlap by prefix: (a|aa)*, (ab|a)+
 * A group that contains a mandatory literal, such as `(?:\.[a-z]+)*`, is treated
 * as safe because each iteration must consume that literal.
 * False positives only ask the user to confirm; false negatives could hang the tab.
 */
export function detectReDoSRisk(pattern: string): ReDoSRisk {
  interface Frame {
    start: number;
    hasRepeat: boolean;
    hasAnchor: boolean;
    /** A repeated wildcard (., [^...], \W, \S, \D) can swallow the anchor, so the anchor no longer pins iterations. */
    hasWildRepeat: boolean;
  }
  const newFrame = (start: number): Frame => ({ start, hasRepeat: false, hasAnchor: false, hasWildRepeat: false });
  const stack: Frame[] = [newFrame(0)];
  let inClass = false;
  let classNegated = false;

  const top = () => stack[stack.length - 1];
  /** Records an atom ending at `end` (exclusive) and returns how many quantifier chars to skip. */
  const consumeAtom = (end: number, isAnchor: boolean, isWild = false): number => {
    const q = readQuantifier(pattern, end);
    if (q?.repeats) top().hasRepeat = true;
    if (q?.repeats && isWild) top().hasWildRepeat = true;
    if (!q && isAnchor) top().hasAnchor = true;
    return q ? q.length : 0;
  };

  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];

    if (ch === '\\') {
      const escaped = pattern[i + 1] ?? '';
      i++;
      const isAnchor = !SHORTHAND_ESCAPES.has(escaped) && !/\d/.test(escaped);
      i += consumeAtom(i + 1, isAnchor, 'WSD'.includes(escaped));
      continue;
    }
    if (inClass) {
      if (ch === ']') {
        inClass = false;
        i += consumeAtom(i + 1, false, classNegated);
      }
      continue;
    }
    if (ch === '[') {
      inClass = true;
      classNegated = pattern[i + 1] === '^';
      if (classNegated) i++;
      if (pattern[i + 1] === ']') i++; // literal ] as first class member
      continue;
    }
    if (ch === '(') {
      stack.push(newFrame(i + 1));
      // Skip group syntax such as ?:, ?<name>, ?=, ?!, ?<=, ?<! so it is not mistaken for literals.
      const prefix = /^\?(?::|<[A-Za-z_$][\w$]*>|=|!|<=|<!)/.exec(pattern.slice(i + 1));
      if (prefix) i += prefix[0].length;
      continue;
    }
    if (ch === ')') {
      if (stack.length === 1) continue; // unbalanced; RegExp will report the syntax error
      const frame = stack.pop()!;
      const q = readQuantifier(pattern, i + 1);
      if (q?.repeats && frame.hasRepeat && (!frame.hasAnchor || frame.hasWildRepeat)) {
        return {
          risky: true,
          reason: 'Nested quantifier detected, e.g. (a+)+. This shape can backtrack exponentially on near-miss input.',
        };
      }
      if (q?.unbounded) {
        const body = pattern.slice(frame.start, i).replace(/^\?(?::|<[A-Za-z_$][\w$]*>|=|!|<=|<!)/, '');
        const branches = splitTopLevelAlternatives(body);
        if (branches.length > 1) {
          for (let x = 0; x < branches.length; x++) {
            for (let y = 0; y < branches.length; y++) {
              if (x !== y && branches[y].startsWith(branches[x])) {
                return {
                  risky: true,
                  reason: 'Repeated alternation with overlapping branches, e.g. (a|aa)*. This can backtrack exponentially.',
                };
              }
            }
          }
        }
      }
      if (frame.hasRepeat || q?.repeats) top().hasRepeat = true;
      if (frame.hasWildRepeat) top().hasWildRepeat = true;
      if (!q && frame.hasAnchor) top().hasAnchor = true;
      if (q) i += q.length;
      continue;
    }
    if (ch === '|') continue;
    const isAnchor = ch !== '.' && ch !== '^' && ch !== '$';
    i += consumeAtom(i + 1, isAnchor, ch === '.');
  }
  return { risky: false, reason: null };
}

/** Advances past an empty match without splitting a surrogate pair in unicode mode. */
function advanceIndex(text: string, index: number, unicode: boolean): number {
  if (!unicode || index + 1 >= text.length) return index + 1;
  const code = text.charCodeAt(index);
  if (code >= 0xd800 && code <= 0xdbff) {
    const next = text.charCodeAt(index + 1);
    if (next >= 0xdc00 && next <= 0xdfff) return index + 2;
  }
  return index + 1;
}

function toRecord(m: RegExpExecArray, index: number): MatchRecord {
  return {
    index,
    start: m.index,
    end: m.index + m[0].length,
    value: m[0],
    groups: m.slice(1).map((g) => (g === undefined ? '' : g)),
    namedGroups: m.groups ? { ...m.groups } : {},
  };
}

/**
 * Runs a pattern against text and returns matches, capture groups and the
 * replacement preview. Never throws: syntax errors come back in `error`.
 */
export function runRegex(
  pattern: string,
  rawFlags: string,
  text: string,
  replacement: string,
  maxMatches = 500
): RegexRunResult {
  if (!pattern) {
    return { error: null, matches: [], replaced: text, truncated: false };
  }
  const flags = normalizeFlags(rawFlags);
  let rx: RegExp;
  try {
    rx = new RegExp(pattern, flags);
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Invalid regular expression.',
      matches: [],
      replaced: text,
      truncated: false,
    };
  }

  const matches: MatchRecord[] = [];
  let truncated = false;
  const unicode = rx.unicode || rx.flags.includes('v');

  if (rx.global || rx.sticky) {
    let m: RegExpExecArray | null;
    while ((m = rx.exec(text)) !== null) {
      matches.push(toRecord(m, matches.length + 1));
      if (m[0].length === 0) {
        rx.lastIndex = advanceIndex(text, rx.lastIndex, unicode);
      }
      if (!rx.global) break; // sticky without global: a single anchored match
      if (matches.length >= maxMatches) {
        truncated = true;
        break;
      }
    }
  } else {
    const m = rx.exec(text);
    if (m) matches.push(toRecord(m, 1));
  }

  const replaced = text.replace(new RegExp(pattern, flags), replacement);
  return { error: null, matches, replaced, truncated };
}
