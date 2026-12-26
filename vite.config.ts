import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// On GitHub Actions the site is served from https://<user>.github.io/silksong-save-lab/
const base = process.env.BASE_PATH ?? (process.env.GITHUB_ACTIONS ? '/silksong-save-lab/' : '/');

export default defineConfig({
  base,
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{ts,mjs}'],
  },
});
