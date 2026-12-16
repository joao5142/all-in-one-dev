import { useState } from 'react'
import { FileDown } from 'lucide-react'
import type { HoursBranding, HoursEntry, HoursProject } from '@shared/hours'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { useHours } from '../hours-store'
import { exportMonthPdf } from '../hours-ui'
import { ReportDocument } from './ReportDocument'

interface ReportPreviewProps {
  branding: HoursBranding
  project: HoursProject
  month: string
  entries: HoursEntry[]
  onClose: () => void
  onEditBranding: () => void
}

/** Mostra a folha do relatório antes de exportar. */
export function ReportPreview({ onClose, onEditBranding, ...report }: ReportPreviewProps) {
  const [busy, setBusy] = useState(false)
  return (
    <Modal
      title="Relatório do mês"
      onClose={onClose}
      width="max-w-[880px]"
      footer={
        <>
          <Button variant="ghost" onClick={onEditBranding} className="mr-auto">
            Dados do relatório
          </Button>
          <Button onClick={onClose}>Fechar</Button>
          <Button
            variant="primary"
            icon={<FileDown size={14} />}
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              const saved = await exportMonthPdf(report.project.id, report.month)
              setBusy(false)
              if (saved) onClose()
            }}
          >
            {busy ? 'Gerando…' : 'Exportar PDF'}
          </Button>
        </>
      }
    >
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={report.project.showSummaryInPdf}
          onChange={(e) =>
            void useHours
              .getState()
              .saveProject({ id: report.project.id, showSummaryInPdf: e.target.checked })
          }
          className="accent-[rgb(var(--accent))]"
        />
        Mostrar o resumo no PDF
        <span className="text-xs text-ink-faint">
          (caixas de dias, lançamentos e valor; vale para este projeto)
        </span>
      </label>
      <div className="max-h-[64vh] overflow-y-auto rounded-lg bg-white p-10">
        <ReportDocument {...report} />
      </div>
    </Modal>
  )
}
