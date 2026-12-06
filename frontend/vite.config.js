import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Builds the Content-Security-Policy at build time, so connect-src is 'self' plus the
// origin of VITE_API_URL. It is written into index.html (meta) and dist/_headers.
function csp(apiUrl) {
  let api = '';
  try { api = apiUrl ? ' ' + new URL(apiUrl).origin : ''; } catch { api = ''; }
  const policy = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${api}`,
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ');
  let outDir = 'dist';
  return {
    name: 'tapewise-csp',
    apply: 'build',
    configResolved(config) { outDir = resolve(config.root, config.build.outDir); },
    transformIndexHtml() {
      return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }];
    },
    closeBundle() {
      writeFileSync(resolve(outDir, '_headers'), [
        '/*',
        `  Content-Security-Policy: ${policy}; frame-ancestors 'none'`,
        '  X-Content-Type-Options: nosniff',
        '  Referrer-Policy: strict-origin-when-cross-origin',
        '  Permissions-Policy: camera=(), microphone=(), geolocation=()',
        '  X-Frame-Options: DENY',
        '',
      ].join('\n'));
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const apiUrl = process.env.VITE_API_URL ?? env.VITE_API_URL ?? '';
  return {
    base: './',                       // relative URLs: works from a domain root or a sub-path
    plugins: [react(), csp(apiUrl)],
    server: {
      port: Number(process.env.FRONTEND_PORT || 5310),
      strictPort: true,
      proxy: { '/api': `http://127.0.0.1:${process.env.BACKEND_PORT || 8310}` },
    },
    build: { outDir: 'dist', emptyOutDir: true },
  };
});
