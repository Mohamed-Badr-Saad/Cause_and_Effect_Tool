import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Build id: baked into the app and written to dist/version.json, so an installed app (PWA) can tell
// that a newer deployment is online and reload itself.
const BUILD_ID = process.env.CE_BUILD_ID || new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

const versionFile = (): Plugin => ({
  name: 'ce-version-file',
  apply: 'build',
  closeBundle() {
    writeFileSync(fileURLToPath(new URL('./dist/version.json', import.meta.url)), JSON.stringify({ build: BUILD_ID }) + '\n');
  },
});

// `npm run build` produces ONE self-contained file: dist/index.html.
// It can be opened by double-clicking, copied to a shared drive, or hosted on any web server.
export default defineConfig({
  plugins: [react(), viteSingleFile(), versionFile()],
  base: './',
  worker: { format: 'es' },
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
});
