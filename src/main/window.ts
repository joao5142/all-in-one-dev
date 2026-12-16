import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow } from 'electron'
import { APP_NAME } from '../shared/brand'

interface WindowState {
  width: number
  height: number
  x?: number
  y?: number
  maximized?: boolean
}

const statePath = (): string => path.join(app.getPath('userData'), 'window-state.json')

function loadState(): WindowState {
  try {
    return JSON.parse(readFileSync(statePath(), 'utf8')) as WindowState
  } catch {
    return { width: 1400, height: 900 }
  }
}

function saveState(win: BrowserWindow): void {
  if (win.isDestroyed() || win.isFullScreen()) return
  try {
    const state: WindowState = { ...win.getNormalBounds(), maximized: win.isMaximized() }
    writeFileSync(statePath(), JSON.stringify(state))
  } catch {
    /* não é crítico */
  }
}

export function createMainWindow(iconPath: string, background = '#111318'): BrowserWindow {
  const state = loadState()
  const win = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 960,
    minHeight: 620,
    show: false,
    backgroundColor: background,
    title: APP_NAME,
    icon: iconPath,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      navigateOnDragDrop: false,
      spellcheck: true,
    },
  })

  if (state.maximized) win.maximize()
  win.once('ready-to-show', () => win.show())
  win.on('close', () => saveState(win))

  // Links externos e navegação: travados em security.ts (vale para todas as janelas).

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) void win.loadURL(devUrl)
  else void win.loadFile(path.join(__dirname, '../renderer/index.html'))

  return win
}
