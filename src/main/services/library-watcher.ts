import { watch, type FSWatcher } from 'node:fs'
import path from 'node:path'
import { HOURS_FOLDER, MCP_STATUS_FILE } from '../../shared/hours'
import { AREA_FOLDER, DATA_DIR, LIBRARY_AREAS, type LibraryArea } from '../../shared/library'
import type { LibraryService } from './library-service'

/**
 * Observa a pasta da biblioteca e avisa qual área mudou, com debounce.
 * Assim a árvore se atualiza quando o usuário mexe nos arquivos pelo Explorer,
 * e as Horas se atualizam quando o Claude lança algo pelo MCP.
 */
export class LibraryWatcher {
  private watcher: FSWatcher | null = null
  private pending = new Set<LibraryArea>()
  private hoursPending = false
  private timer: NodeJS.Timeout | null = null

  constructor(
    private readonly library: LibraryService,
    private readonly onChange: (area: LibraryArea) => void,
    private readonly onHoursChange: () => void = () => undefined,
  ) {}

  start(): void {
    this.stop()
    try {
      this.watcher = watch(this.library.getRoot(), { recursive: true }, (_event, file) => {
        if (!file) return
        const parts = String(file).split(path.sep)
        const top = parts[0]
        const area = LIBRARY_AREAS.find((a) => AREA_FOLDER[a] === top)
        if (area) this.queue(area)
        else if (top === HOURS_FOLDER || (top === DATA_DIR && parts[1] === MCP_STATUS_FILE)) this.queue(null)
      })
      this.watcher.on('error', () => this.stop())
    } catch {
      // `recursive` não é suportado em todo sistema; a interface ainda atualiza após cada ação.
      this.watcher = null
    }
  }

  restart(): void {
    this.start()
  }

  stop(): void {
    this.watcher?.close()
    this.watcher = null
  }

  /** `null` = mudou algo das Horas (que não é uma área com árvore de arquivos). */
  private queue(area: LibraryArea | null): void {
    if (area) this.pending.add(area)
    else this.hoursPending = true
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      for (const a of this.pending) this.onChange(a)
      this.pending.clear()
      if (this.hoursPending) this.onHoursChange()
      this.hoursPending = false
    }, 250)
  }
}
