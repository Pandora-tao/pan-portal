import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  base: '/codex/',
  plugins: [vue()],
  server: {
    host: '::',
    port: 5178,
    strictPort: true,
    allowedHosts: ['mm', 'pan5.xyz'],
    proxy: {
      '/api': { target: 'http://127.0.0.1:8080', changeOrigin: true },
    },
  },
})
