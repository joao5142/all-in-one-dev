import { Menu, Tray, app, nativeImage, type MenuItemConstructorOptions } from 'electron'
import type { AppCommand } from '../shared/ipc'
import { APP_NAME } from '../shared/brand'

type Send = (command: AppCommand) => void

const TOOLS: Array<{ id: string; label: string; key: string }> = [
  { id: 'home', label: 'Início', key: 'CmdOrCtrl+0' },
  { id: 'code', label: 'Código', key: 'CmdOrCtrl+1' },
  { id: 'xml', label: 'XML', key: 'CmdOrCtrl+2' },
  { id: 'diagrams', label: 'Diagramas', key: 'CmdOrCtrl+3' },
  { id: 'notes', label: 'Notas', key: 'CmdOrCtrl+4' },
  { id: 'focus', label: 'Foco', key: 'CmdOrCtrl+5' },
  { id: 'hours', label: 'Horas', key: 'CmdOrCtrl+6' },
  { id: 'assistant', label: 'Assistente', key: 'CmdOrCtrl+7' },
  { id: 'wiki', label: 'Wiki', key: 'CmdOrCtrl+8' },
  { id: 'docs', label: 'Docs', key: 'CmdOrCtrl+9' },
  { id: 'settings', label: 'Ajustes', key: 'CmdOrCtrl+,' },
]

/** Menu da aplicação. Os atalhos de ferramenta ficam aqui para aparecerem no menu. */
export function buildAppMenu(send: Send): void {
  const isMac = process.platform === 'darwin'
  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' as const }] : []),
    {
      label: 'Ir para',
      submenu: [
        ...TOOLS.map((t) => ({
          label: t.label,
          accelerator: t.key,
          click: () => send({ type: 'navigate', tool: t.id }),
        })),
        { type: 'separator' },
        // A interface trata Ctrl+K; aqui só mostramos o atalho no menu.
        {
          label: 'Paleta de comandos',
          accelerator: 'CmdOrCtrl+K',
          registerAccelerator: false,
          click: () => send({ type: 'command-palette' }),
        },
      ],
    },
    { role: 'editMenu', label: 'Editar' },
    {
      label: 'Visualizar',
      submenu: [
        { role: 'reload', label: 'Recarregar' },
        { role: 'toggleDevTools', label: 'Ferramentas do desenvolvedor' },
        { type: 'separator' },
        // Passam pela interface para o tamanho ficar salvo em Ajustes → Aparência.
        {
          label: 'Aumentar texto',
          accelerator: 'CmdOrCtrl+=',
          click: () => send({ type: 'text-size', step: 1 }),
        },
        {
          label: 'Aumentar texto',
          accelerator: 'CmdOrCtrl+Plus',
          visible: false,
          click: () => send({ type: 'text-size', step: 1 }),
        },
        {
          label: 'Diminuir texto',
          accelerator: 'CmdOrCtrl+-',
          click: () => send({ type: 'text-size', step: -1 }),
        },
        {
          label: 'Tamanho normal do texto',
          accelerator: 'CmdOrCtrl+Shift+0',
          click: () => send({ type: 'text-size', step: 0 }),
        },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Tela cheia' },
      ],
    },
    {
      label: 'Foco',
      submenu: [15, 25, 50].map((minutes) => ({
        label: `Foco rápido de ${minutes} min`,
        click: () => send({ type: 'quick-focus', minutes }),
      })),
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

export function createTray(iconPath: string, send: Send, show: () => void): Tray | null {
  try {
    const image = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
    const tray = new Tray(image)
    tray.setToolTip(APP_NAME)
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: `Abrir ${APP_NAME}`, click: show },
        { type: 'separator' },
        ...[15, 25, 50].map((minutes) => ({
          label: `Foco rápido de ${minutes} min`,
          click: () => {
            show()
            send({ type: 'quick-focus', minutes })
          },
        })),
        { type: 'separator' },
        { label: 'Sair', click: () => app.quit() },
      ]),
    )
    tray.on('click', show)
    return tray
  } catch {
    return null
  }
}
