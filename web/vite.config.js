import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { proxy } from '../shared/api-proxy.mjs'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy, cors: false },
  preview: { proxy, cors: false },
})
