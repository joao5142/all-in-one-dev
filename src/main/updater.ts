import { app } from 'electron'
import { autoUpdater, type AppUpdater } from 'electron-updater'
import { friendlyUpdateError, updateSupport, type UpdateInfo, type UpdateState } from '../shared/updates'
import type { KvStore } from './services/kv-store'

/** Primeira busca alguns segundos depois de abrir (para não competir com a abertura), depois a cada 6 h. */
const FIRST_CHECK_MS = 20_000
const EVERY_MS = 6 * 60 * 60 * 1000
const AUTO_KEY = 'updates-auto'

/**
 * Busca, baixa e instala versões novas a partir das Releases do GitHub.
 *
 * Segurança:
 * - Só HTTPS, só o repositório do `publish` no electron-builder.yml (o endereço não vem da tela).
 * - O electron-updater confere o SHA-512 do instalador contra o `latest.yml` da versão; arquivo
 *   diferente é descartado. No Windows com o app assinado, também recusa instalador de outro publicador.
 * - Nunca volta para uma versão mais velha nem instala pré-lançamento.
 * - Nada é instalado sem você: baixa em segundo plano e troca ao reiniciar ou ao fechar o app.
 * - Com a busca automática desligada, o app não fala com o GitHub até você clicar em "Procurar agora".
 */
export class Updater {
  private state: UpdateState
  private auto = true
  private updater: AppUpdater | null = null
  private timer: NodeJS.Timeout | null = null

  constructor(
    private readonly kv: KvStore,
    private readonly notify: (info: UpdateInfo) => void,
  ) {
    const support = updateSupport({
      packaged: app.isPackaged,
      platform: process.platform,
      portable: Boolean(process.env['PORTABLE_EXECUTABLE_DIR']),
      appImage: Boolean(process.env['APPIMAGE']),
      // Mude para true quando o app do macOS for assinado e notarizado (docs/VERSOES.md).
      macSigned: false,
    })
    this.state = support.ok ? { status: 'idle' } : { status: 'unsupported', reason: support.reason }
  }

  info(): UpdateInfo {
    return { current: app.getVersion(), auto: this.auto, state: this.state }
  }

  async start(): Promise<void> {
    this.auto = (await this.kv.get(AUTO_KEY)) !== 'false'
    if (this.state.status === 'unsupported') return
    this.schedule()
  }

  async setAuto(on: boolean): Promise<UpdateInfo> {
    this.auto = on
    await this.kv.set(AUTO_KEY, on ? 'true' : 'false')
    if (this.state.status !== 'unsupported') this.schedule()
    this.emit()
    return this.info()
  }

  /** "Procurar agora": vale mesmo com a busca automática desligada. */
  async check(): Promise<UpdateInfo> {
    const s = this.state.status
    if (s === 'unsupported' || s === 'checking' || s === 'downloading' || s === 'ready') return this.info()
    this.set({ status: 'checking' })
    try {
      await this.client().checkForUpdates()
    } catch (err) {
      this.fail(err)
    }
    return this.info()
  }

  /** Fecha o app e instala a versão baixada (o app reabre sozinho). */
  install(): void {
    if (this.state.status !== 'ready' || !this.updater) return
    // isSilent=false: no Windows mostra o progresso do instalador; forceRunAfter=true: reabre o app.
    this.updater.quitAndInstall(false, true)
  }

  private schedule(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (!this.auto) return
    const tick = (delay: number): void => {
      this.timer = setTimeout(() => {
        void this.check().finally(() => tick(EVERY_MS))
      }, delay)
    }
    tick(this.state.status === 'idle' ? FIRST_CHECK_MS : EVERY_MS)
  }

  /** Cria o electron-updater só quando precisa (e só onde ele funciona). */
  private client(): AppUpdater {
    if (this.updater) return this.updater
    // `autoUpdater` só é criado no primeiro acesso (escolhe o instalador do sistema nessa hora).
    autoUpdater.autoDownload = true
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.allowPrerelease = false
    autoUpdater.allowDowngrade = false
    autoUpdater.fullChangelog = false
    // Sem log em arquivo: os avisos já aparecem nos Ajustes.
    autoUpdater.logger = null

    autoUpdater.on('update-not-available', () => this.set({ status: 'up-to-date', checkedAt: Date.now() }))
    autoUpdater.on('update-available', (info) =>
      this.set({ status: 'downloading', version: info.version, percent: 0 }),
    )
    autoUpdater.on('download-progress', (p) => {
      if (this.state.status !== 'downloading') return
      const percent = Math.max(0, Math.min(100, Math.round(p.percent)))
      if (percent !== this.state.percent) this.set({ ...this.state, percent })
    })
    autoUpdater.on('update-downloaded', (info) => this.set({ status: 'ready', version: info.version }))
    autoUpdater.on('error', (err) => this.fail(err))
    this.updater = autoUpdater
    return autoUpdater
  }

  private fail(err: unknown): void {
    // Uma falha depois do download não apaga o "pronto para instalar".
    if (this.state.status === 'ready') return
    this.set({ status: 'error', message: friendlyUpdateError(err), checkedAt: Date.now() })
  }

  private set(state: UpdateState): void {
    this.state = state
    this.emit()
  }

  private emit(): void {
    this.notify(this.info())
  }
}
