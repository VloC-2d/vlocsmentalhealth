import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { dailyOsFsBridge } from './server/fsBridge.ts'

// Daily OS — local-first personal hub.
// The fs bridge exposes a tiny /api that reads/writes real files in ~/DailyOS-Data
// (override with the DAILYOS_DATA_DIR environment variable).
export default defineConfig({
  plugins: [react(), dailyOsFsBridge()],
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
})
