import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';

const buildId = Date.now().toString(36);

function stampServiceWorker() {
  return {
    name: 'stamp-sw',
    apply: 'build',
    closeBundle() {
      const file = path.resolve(__dirname, 'dist/sw.js');
      if (fs.existsSync(file)) fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('__BUILD_ID__', buildId));
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), stampServiceWorker()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
});
