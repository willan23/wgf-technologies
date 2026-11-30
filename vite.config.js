import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// `vite preview` serves the same security headers as production (vercel.json),
// so CSP regressions show up locally before deploy.
const vercel = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf-8'))
const productionHeaders = Object.fromEntries(
  vercel.headers.find((h) => h.source === '/(.*)').headers.map(({ key, value }) => [key, value]),
)

export default defineConfig({
  plugins: [react()],
  preview: {
    headers: productionHeaders,
  },
  // Vite 8 uses Rolldown: object-form manualChunks was removed.
  // Equivalent vendor splits via codeSplitting groups.
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { test: /node_modules\/three(?:\/|$)/, name: 'three' },
            { test: /node_modules\/(?:motion-dom|motion-utils|framer-motion)(?:\/|$)/, name: 'motion' },
            { test: /node_modules\/(?:react-router-dom|react-router)(?:\/|$)/, name: 'router' },
          ],
        },
      },
    },
  },
})
