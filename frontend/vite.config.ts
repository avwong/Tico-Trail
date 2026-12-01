import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

// Los bindings generados con `stellar contract bindings typescript` se
// importan directo desde su código fuente con el alias "tico_trail".
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      tico_trail: fileURLToPath(new URL('./packages/tico_trail/src/index.ts', import.meta.url)),
    },
  },
  define: {
    global: 'globalThis',
  },
})
