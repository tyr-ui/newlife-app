import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { renderShellWorker } from './scripts/app-shell-worker.mjs';

// Embed the checked-out source revision in the running bundle, never fetch latest main.
function buildRevision(command) {
  if (command !== 'build') return '';
  try {
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8', stdio:['ignore','pipe','ignore']}).trim();
    return /^[0-9a-f]{40}$/.test(sha) ? sha.slice(0, 12) : '';
  } catch { return ''; }
}

export default defineConfig(({command}) => ({
  define: { __APP_BUILD_SHA__: JSON.stringify(buildRevision(command)) },
  plugins: [
    react(),
    {
      name: 'newlife-app-shell',
      apply: 'build',
      enforce: 'post',
      generateBundle(_, bundle) {
        const assets = Object.keys(bundle).filter((name) => /\.(?:js|css)$/.test(name)).sort();
        const hash = createHash('sha256').update(assets.join('\n'));
        hash.update(readFileSync('scripts/app-shell-worker.mjs'));
        hash.update(readFileSync('vite.config.js'));
        for (const file of ['index.html', 'public/manifest.webmanifest', 'public/icon-180.png', 'public/icon-192.png', 'public/icon-512.png']) {
          hash.update(readFileSync(file));
        }
        const version = hash.digest('hex').slice(0, 16);
        const shell = ['/', '/manifest.webmanifest', '/icon-180.png', '/icon-192.png', '/icon-512.png', ...assets.map((name) => '/' + name)];
        this.emitFile({
          type: 'asset', fileName: 'sw.js',
          source: renderShellWorker(version,shell),
        });
      },
    },
  ],
}));
