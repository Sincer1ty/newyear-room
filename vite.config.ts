import { defineConfig } from 'vite';

// GitHub Pages처럼 하위 경로에 올려도 동작하도록 상대 경로로 빌드한다.
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 800 },
});
