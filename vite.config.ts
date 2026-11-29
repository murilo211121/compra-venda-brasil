import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' faz o site funcionar em qualquer subpasta (ex.: usuario.github.io/compra-venda-brasil/)
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 1200,
  },
})
