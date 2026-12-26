import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The bot serves the build at /app (see SitePages.cs). "npm run dev" sends API calls to a running preview.
const bot = process.env.HAPPYMIX_URL ?? 'http://localhost:5190';

export default defineConfig({
  base: '/app/',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    outDir: '../HappyMix.Bot/spa',
    emptyOutDir: true,
    sourcemap: false,
    // The second page is for guests who open someone's shared profile; the bot serves it at /p.
    rolldownOptions: { input: ['index.html', 'guest.html'] },
  },
  server: {
    proxy: Object.fromEntries(['/api', '/live', '/preview', '/login', '/happymix.svg'].map((path) => [path, bot])),
  },
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'], setupFiles: ['src/test/setup.ts'], css: false },
});
