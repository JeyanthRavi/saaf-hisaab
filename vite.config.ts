import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig({ plugins: [react()], server: { proxy: { '/api/speech': { target: 'http://127.0.0.1:8787', changeOrigin: true } } }, preview: { proxy: { '/api/speech': { target: 'http://127.0.0.1:8787', changeOrigin: true } } }, test: { include: ['src/**/*.test.ts'], coverage: { provider: 'v8', include: ['src/domain.ts'], reporter: ['text','html'] } } });
