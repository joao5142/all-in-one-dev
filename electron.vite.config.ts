import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

const shared = resolve(__dirname, 'src/shared')
// Só o DTLS e o SCTP do werift entram no app; o pacote inteiro fica fora do instalador.
const werift = {
  '#werift/dtls': resolve(__dirname, 'node_modules/werift/lib/dtls/src/index.js'),
  '#werift/sctp': resolve(__dirname, 'node_modules/werift/lib/sctp/src/index.js'),
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: { '@shared': shared, ...werift } },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: { '@shared': shared } },
  },
  renderer: {
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src/renderer/src'),
        '@shared': shared,
      },
    },
    plugins: [react()],
  },
})
