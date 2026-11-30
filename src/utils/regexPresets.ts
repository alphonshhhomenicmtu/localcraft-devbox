export interface RegexPreset {
  id: string;
  label: string;
  pattern: string;
  flags: string;
  sample: string;
  replacement: string;
}

export const REGEX_PRESETS: RegexPreset[] = [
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
