import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src/renderer/src'),
      '@shared': resolve(__dirname, 'src/shared'),
      '#werift/dtls': resolve(__dirname, 'node_modules/werift/lib/dtls/src/index.js'),
      '#werift/sctp': resolve(__dirname, 'node_modules/werift/lib/sctp/src/index.js'),
    },
  },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    environment: 'node',
  },
})
