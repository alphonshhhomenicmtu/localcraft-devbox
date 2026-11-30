import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import path from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const rootDir = import.meta.dirname;

/**
 * Production-only Content Security Policy. `connect-src 'none'` makes the
 * "nothing leaves your browser" promise enforceable: fetch/XHR/WebSocket/beacon
 * calls are blocked by the browser itself. Inline scripts are allowed by hash only.
 * Not applied in dev because Vite's HMR client needs a WebSocket.
 */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'localcraft-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const hashes: string[] = [];
        const inlineScript = /<script(?![^>]*\bsrc=)(?![^>]*type="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/g;
        for (const match of html.matchAll(inlineScript)) {
          hashes.push(`'sha256-${createHash('sha256').update(match[1]).digest('base64')}'`);
        }
        const policy = [
          "default-src 'self'",
          `script-src 'self' ${hashes.join(' ')}`.trim(),
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob:",
          "font-src 'self'",
          "connect-src 'none'",
          "object-src 'none'",
          "base-uri 'none'",
          "form-action 'none'",
        ].join('; ');
        return html.replace(
          '<meta charset="UTF-8" />',
          `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`
        );
      },
    },
  };
}

export default defineConfig({
  // Relative base so the static build works from any sub-path (GitHub Pages, IPFS, file shares).
  base: './',
  plugins: [react(), tailwindcss(), contentSecurityPolicy()],
  resolve: {
    alias: {
      '@': path.resolve(rootDir, '.'),
    },
  },
  server: {
    hmr: process.env.DISABLE_HMR !== 'true',
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
