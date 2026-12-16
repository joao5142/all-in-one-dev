/**
 * Atualização automática do app (electron-updater lendo as Releases do GitHub).
 *
 * Fica aqui o que não depende do Electron: quando a atualização automática funciona,
 * o formato do estado que vai para a tela e o endereço das notas de uma versão.
 */

/** Repositório de onde vêm as versões (o mesmo do `publish` no electron-builder.yml). */
export const RELEASES_REPO = 'joao5142/all-in-one-dev'

export type UpdateState =
  /** Esta instalação não se atualiza sozinha (rodando do código, versão portátil, .deb, macOS sem assinatura). */
  | { status: 'unsupported'; reason: string }
  /** Ainda não procurou (ou a busca automática está desligada). */
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'up-to-date'; checkedAt: number }
  /** Achou uma versão nova e está baixando. */
  | { status: 'downloading'; version: string; percent: number }
  /** Baixou e conferiu: instala ao reiniciar (ou ao fechar o app). */
  | { status: 'ready'; version: string }
  | { status: 'error'; message: string; checkedAt: number }

export interface UpdateInfo {
  current: string
  auto: boolean
  state: UpdateState
}

export interface UpdateEnvironment {
  packaged: boolean
  platform: string
  /** Versão portátil do Windows (o electron-builder define PORTABLE_EXECUTABLE_DIR). */
  portable: boolean
  /** Linux rodando como AppImage (variável APPIMAGE). */
  appImage: boolean
  /** O app do macOS foi assinado e notarizado (sem isso o macOS recusa a troca). */
  macSigned: boolean
}

/** Esta instalação consegue se atualizar sozinha? Se não, diz por quê (aparece nos Ajustes). */
export function updateSupport(env: UpdateEnvironment): { ok: true } | { ok: false; reason: string } {
  if (!env.packaged) return { ok: false, reason: 'Rodando a partir do código: atualize com git pull.' }
  if (env.platform === 'win32') {
    return env.portable
      ? { ok: false, reason: 'A versão portátil não se atualiza sozinha: baixe a nova na página de versões.' }
      : { ok: true }
  }
  if (env.platform === 'darwin') {
    return env.macSigned
      ? { ok: true }
      : { ok: false, reason: 'No macOS, a atualização automática exige o app assinado pela Apple.' }
  }
  if (env.platform === 'linux') {
    return env.appImage
      ? { ok: true }
      : { ok: false, reason: 'Instalado pelo .deb: atualize instalando o .deb novo.' }
  }
  return { ok: false, reason: 'Sistema sem atualização automática.' }
}

const VERSION = /^\d+\.\d+\.\d+$/

/** Página da versão no GitHub. Só aceita número de versão, nunca um endereço vindo de fora. */
export function releaseNotesUrl(version: string): string | null {
  return VERSION.test(version) ? `https://github.com/${RELEASES_REPO}/releases/tag/v${version}` : null
}

/** Mensagem curta para a tela, sem detalhes técnicos (nem endereços com parâmetros). */
export function friendlyUpdateError(raw: unknown): string {
  const text = raw instanceof Error ? raw.message : String(raw)
  if (/ENOTFOUND|ENETUNREACH|ECONNREFUSED|ETIMEDOUT|ERR_INTERNET_DISCONNECTED|net::ERR_/i.test(text))
    return 'Sem conexão com o GitHub. Tenta de novo mais tarde.'
  if (/sha512|checksum/i.test(text)) return 'O arquivo baixado não bateu com o esperado e foi descartado.'
  if (/signature|signed|publisher/i.test(text))
    return 'A atualização não tem a assinatura esperada e foi recusada.'
  if (/latest.*\.yml|404/i.test(text)) return 'Ainda não há versão publicada para este sistema.'
  return 'Não foi possível procurar atualizações agora.'
}
