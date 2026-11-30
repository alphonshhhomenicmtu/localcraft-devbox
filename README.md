# LocalCraft DevBox

Five small developer and pricing tools in one static page. Everything runs in your browser: no backend, no analytics, no API keys. The production build ships a Content Security Policy with `connect-src 'none'`, so the browser itself blocks any network request the app might try to make.

## Tools

| # | Tool | What it does |
|---|------|--------------|
| 1 | **JSON / YAML / CSV & Diff** | Format, minify, sort keys and convert between JSON, YAML and CSV (RFC 4180 quoting). Structural diff with JSONPath-style paths and a Markdown summary you can paste into a PR. |
| 2 | **JWT & Base64 / Hex** | Decode JWTs offline, watch `exp`/`nbf` count down live, and verify HS256/384/512 signatures with Web Crypto. Two-way UTF-8 / Base64 / Base64URL / Hex converter that keeps binary data intact. |
| 3 | **Regex Live Lab** | Live match highlighting, numbered and named capture groups, replacement preview, presets and a cheatsheet. Patterns with catastrophic-backtracking shapes such as `(a+)+` are paused until you confirm, so a bad regex can't freeze the tab. |
| 4 | **Web Crypto & Passwords** | SHA-256/384/512 (and SHA-1 for legacy checksums) for text or local files, checksum comparison, HMAC-SHA256, bulk UUID v4, and random passwords or passphrases from a 256-word list (8 bits per word). |
| 5 | **Net Margin Calculator** | SaaS, e-commerce and freelance models with gateway fees, VAT (inclusive or exclusive), refunds, COGS, ad spend and overhead. Shows break-even ROAS, break-even volume and a 12-month projection you can export as CSV. |

Press <kbd>Cmd/Ctrl</kbd> + <kbd>K</kbd> for the command palette, or <kbd>Alt/Option</kbd> + <kbd>1</kbd>–<kbd>5</kbd> to jump straight to a tool. The share button encodes the current tool state into the URL hash (`#preset=...`). The hash never reaches a server, and every value read back from it is validated before use.

## How the margin math works

For one month at volume `n` and unit price `p`:

```
gross        = p × n
refunds      = gross × refund%
VAT          = inclusive ? (gross − refunds) − (gross − refunds) / (1 + vat%) : 0
gateway      = charged × gateway% + fixedFee × n     (charged = gross, or gross × (1 + vat%) when VAT is added on top)
net profit   = gross − refunds − VAT − gateway − COGS × n − ads × n − overhead

break-even ROAS   = p / (unit contribution before ads)
break-even volume = ceil(overhead / (unit contribution after ads))
```

When prices are tax-exclusive, VAT is charged on top and passed through to the tax authority, so it does not reduce profit. The processor still takes its percentage of the full charge, which the model includes. Gateway fees on refunded orders are kept, which matches how most processors behave.

## Getting started

Requires Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # Vitest suite
npm run typecheck  # tsc --noEmit
npm run build      # static output in dist/
```

The build uses a relative base (`./`), so `dist/` can be served from any sub-path, including GitHub Pages project sites and IPFS.

## Tests

`tests/` covers the core logic of each tool:

- **Data:** JSON ↔ CSV round-trip with quotes, commas and newlines; YAML round-trip; diff paths for added, removed and changed keys; unterminated-quote detection.
- **JWT & encoding:** decoding and HS256 verification of a public sample token, Base64URL alphabet and padding, UTF-8 and binary round-trips.
- **Regex:** numbered and named groups, zero-length and surrogate-pair handling, the match cap, and the ReDoS heuristic tested against known-bad and known-safe patterns.
- **Crypto:** NIST SHA-256/384/512 vectors, RFC 4231 HMAC vectors, UUID v4 format, wordlist size and entropy.
- **Margin:** hand-checked P&L figures, inclusive vs. exclusive VAT, break-even ROAS and volume, the projection, and the share-link sanitizer.

## Limitations

- The ReDoS check is a static heuristic. It catches the common exponential shapes (nested quantifiers, overlapping repeated alternation) but not every polynomial blow-up. The 500-match cap limits output size, not the time a single match takes.
- CSV has no `null` type. Nested objects are flattened to dot-path columns and primitive arrays to `a; b`, so converting nested JSON to CSV and back doesn't return the original structure.
- File hashing reads the whole file into memory. Very large files (several GB) can exceed browser limits; the tool reports the error instead of failing silently.

## License

[MIT](./LICENSE)
