import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { ReportPrintPage } from '@/features/hours'
import { startToolHues } from './app/tool-hues'
import { applyCachedTheme } from '@/platform/appearance/appearance-store'
import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import './styles/globals.css'

// A mesma interface serve de "impressora": numa janela oculta, o endereço
// `#report?...` mostra só a folha do relatório, que o processo principal vira PDF.
const isReport = window.location.hash.startsWith('#report')
if (isReport) {
  document.documentElement.classList.add('report-mode')
  document.documentElement.dataset.theme = 'papel'
} else applyCachedTheme()
startToolHues()

createRoot(document.getElementById('root')!).render(
  <StrictMode>{isReport ? <ReportPrintPage /> : <App />}</StrictMode>,
)
