import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' → GitHub Pages 같은 하위 경로에서도 그대로 동작
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5199 },
});
