import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  envDir: fileURLToPath(new URL('..', import.meta.url)),
  publicDir: fileURLToPath(new URL('../public', import.meta.url)),
  plugins: [react(), {
    name: 'sta-install-assets',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: JSON.stringify({ id: '/', name: 'Sardegna Trail Avventura · Prova', short_name: 'STA', start_url: '/', scope: '/', display: 'standalone', background_color: '#faf7f0', theme_color: '#352e25', icons: [{ src: '/app-icon.png', sizes: '180x180', type: 'image/png' }] }) });
      this.emitFile({ type: 'asset', fileName: 'app-icon.png', source: readFileSync(new URL('../public/media/apple-touch-icon.png', import.meta.url)) });
      this.emitFile({ type: 'asset', fileName: 'device-sw.js', source: readFileSync(new URL('./device-sw.js', import.meta.url)) });
    },
  }],
  server: { host: '0.0.0.0', port: 5180, strictPort: true },
  build: { outDir: '/private/tmp/sta-app-prototype-build', emptyOutDir: true, copyPublicDir: false },
});
