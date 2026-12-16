/// <reference types="electron-vite/node" />
/**
 * Abre o processo do SQLite (sqlite-process-entry.ts) e conversa com ele.
 * "Encerrar" mata o processo: é o que para uma consulta pela metade.
 */
import { utilityProcess } from 'electron'
import entryPath from './sqlite-process-entry?modulePath'
import type { SqliteChannel } from './services/sql/sqlite-driver'

interface Reply {
  id: number
  ok: boolean
  value?: unknown
  error?: { message: string; code?: string; errcode?: number }
}

const toError = (e: { message: string; code?: string; errcode?: number }): Error =>
  Object.assign(new Error(e.message), { code: e.code, errcode: e.errcode })

export function spawnSqliteProcess(file: string): Promise<SqliteChannel> {
  return new Promise((resolve, reject) => {
    const child = utilityProcess.fork(entryPath, [], {
      serviceName: 'All in One Dev · SQLite',
      stdio: 'ignore',
    })
    const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
    let seq = 0
    let opened = false
    let alive = true
    const failAll = (err: Error) => {
      for (const p of pending.values()) p.reject(err)
      pending.clear()
    }
    child.on('spawn', () => child.postMessage({ open: file }))
    child.on('message', (m: Reply | { ready: boolean; error?: Reply['error'] }) => {
      if ('ready' in m) {
        if (!m.ready) {
          reject(toError(m.error ?? { message: 'Não consegui abrir o arquivo.' }))
          child.kill()
          return
        }
        opened = true
        resolve({
          request(req) {
            if (!alive) return Promise.reject(new Error('A conexão com o arquivo foi encerrada.'))
            return new Promise((res, rej) => {
              const id = ++seq
              pending.set(id, { resolve: res, reject: rej })
              child.postMessage({ id, req })
            })
          },
          terminate() {
            failAll(new Error('A consulta foi interrompida.'))
            alive = false
            child.kill()
          },
        })
        return
      }
      const p = pending.get(m.id)
      if (!p) return
      pending.delete(m.id)
      if (m.ok) p.resolve(m.value)
      else p.reject(toError(m.error ?? { message: 'Erro no SQLite.' }))
    })
    child.on('exit', () => {
      alive = false
      if (!opened) reject(new Error('O processo do SQLite fechou antes de abrir o arquivo.'))
      failAll(new Error('A conexão com o arquivo foi encerrada.'))
    })
  })
}
