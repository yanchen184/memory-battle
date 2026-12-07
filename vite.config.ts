import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

// https://vite.dev/config/
export default defineConfig({
  // 自訂網域（memory.yanchen.app）部署時設 VITE_BASE=/
  base: process.env.VITE_BASE || '/memory-battle/',
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
