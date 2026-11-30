export type ToolId = 'formatter' | 'jwt' | 'regex' | 'crypto' | 'margin';

export interface ToolMeta {
  id: ToolId;
  name: string;
  shortName: string;
  description: string;
  shortcut: string;
  keywords: string[];
}

export const TOOLS: ToolMeta[] = [
  {
    id: 'formatter',
    name: 'JSON / YAML / CSV & Diff',
    shortName: 'Data & Diff',
    description: 'Format, minify, convert JSON, YAML, and CSV, inspect byte size & key depth, and diff schemas.',
    shortcut: '1',
    keywords: ['json', 'yaml', 'csv', 'format', 'pretty', 'minify', 'diff', 'schema', 'convert'],
  },
  {
    id: 'jwt',
    name: 'JWT & Base64 / Hex',
    shortName: 'JWT & Encoding',
    description: 'Inspect JWT headers, payloads, and live expiration countdowns offline alongside Base64/Hex encoding.',
    shortcut: '2',
    keywords: ['jwt', 'token', 'decode', 'base64', 'base64url', 'hex', 'utf8', 'hmac', 'claims'],
  },
  {
    id: 'regex',
    name: 'Regex Live Lab',
    shortName: 'Regex Lab',
    description: 'Real-time match highlighting, capture group table, replacement preview, presets, and syntax cheatsheet.',
    shortcut: '3',
    keywords: ['regex', 'regexp', 'match', 'capture', 'replace', 'flags', 'semver', 'email', 'ipv4', 'evm'],
  },
  {
    id: 'crypto',
    name: 'Web Crypto & Passwords',
    shortName: 'Crypto & UUID',
    description: 'Local SHA-256/384/512 text and file hashing, HMAC-SHA256 verification, UUID v4, and entropy passphrases.',
    shortcut: '4',
    keywords: ['sha256', 'sha512', 'hash', 'file', 'checksum', 'hmac', 'uuid', 'password', 'passphrase', 'entropy'],
  },
  {
    id: 'margin',
    name: 'Net Margin Calculator',
    shortName: 'Margin Calc',
    description: 'Model SaaS, Freelance, and E-Commerce fees, taxes, ad spend, break-even ROAS, and 12-month projections.',
    shortcut: '5',
    keywords: ['saas', 'ecommerce', 'freelance', 'margin', 'profit', 'roas', 'cac', 'vat', 'stripe', 'pricing', 'csv'],
  },
];

export interface MarginPresetState {
  model: 'saas' | 'ecommerce' | 'freelance';
  currency: 'USD' | 'EUR' | 'GBP' | 'JPY';
  unitPrice: number;
  monthlyVolume: number;
  gatewayPercent: number;
  gatewayFixed: number;
  taxPercent: number;
  taxInclusive: boolean;
  unitCogs: number;
  monthlyOverhead: number;
  adSpendPerUnit: number;
  refundRatePercent: number;
  monthlyGrowthPercent: number;
}
