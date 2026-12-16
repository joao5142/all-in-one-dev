import { useEffect, useState } from 'react'
import type { HoursBranding, HoursEntry, HoursProject } from '@shared/hours'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { ReportDocument } from './ReportDocument'

interface ReportData {
  branding: HoursBranding
  project: HoursProject
  month: string
  entries: HoursEntry[]
}

/**
 * Página aberta pelo processo principal numa janela oculta (`#report?project=…&month=…`).
 * Monta o relatório, espera as fontes e avisa que pode virar PDF.
 */
export function ReportPrintPage() {
  const [data, setData] = useState<ReportData | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#report\??/, ''))
    const projectId = params.get('project') ?? ''
    const month = params.get('month') ?? ''
    void (async () => {
      try {
        const config = await api.hours.config()
        const project = config.projects.find((p) => p.id === projectId)
        if (!project) throw new Error('Projeto não encontrado.')
        setData({
          branding: config.branding,
          project,
          month,
          entries: await api.hours.month(projectId, month),
        })
      } catch (err) {
        api.hours.reportReady(errorMessage(err))
      }
    })()
  }, [])

  useEffect(() => {
    if (!data) return
    // Depois de pintar e de as fontes carregarem, o PDF sai igual à tela.
    void document.fonts.ready.then(() => requestAnimationFrame(() => api.hours.reportReady()))
  }, [data])

  return data ? <ReportDocument {...data} /> : null
}
