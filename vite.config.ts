import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  build: {
    lib: { entry: resolve(import.meta.dirname, 'src/index.tsx'), formats: ['es'], fileName: () => 'plugin.js' },
    // Scalpel provides these at runtime through its import map.
    rollupOptions: {
      external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', '@scalpelpoe/plugin-sdk'],
    },
    sourcemap: true,
  },
})
