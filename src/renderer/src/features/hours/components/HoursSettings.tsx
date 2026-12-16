import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { BILLING_LABEL, formatMoney, type HoursProject } from '@shared/hours'
import { Button } from '@/components/ui/Button'
import { Status } from '@/components/ui/Status'
import { SettingRow } from '@/components/ui/SettingRow'
import { relativeTime } from '@/lib/time'
import { useHours } from '../hours-store'
import { createProject } from '../hours-ui'
import { BrandingDialog } from './BrandingDialog'
import { McpDialog } from './McpDialog'
import { ProjectDialog } from './ProjectPanel'

/** Ajustes das Horas: projetos e cobrança, dados do relatório e conexão com o Claude (MCP). */
export function HoursSettings() {
  const config = useHours((s) => s.config)
  const mcp = useHours((s) => s.mcp)
  const [editing, setEditing] = useState<HoursProject | null>(null)
  const [dialog, setDialog] = useState<'branding' | 'mcp' | null>(null)

  useEffect(() => {
    if (!useHours.getState().config) void useHours.getState().load()
  }, [])

  if (!config) return <p className="text-ink-muted">Carregando…</p>
  const { branding } = config
  const billing = (p: HoursProject) =>
    p.billing === 'hourly'
      ? `por hora · ${formatMoney(p.hourlyRate)}`
      : p.billing === 'fixed' && p.fixedAmount !== null
        ? `valor fixo · ${formatMoney(p.fixedAmount)}`
        : BILLING_LABEL[p.billing].toLowerCase()

  return (
    <div className="flex flex-col gap-3">
      <SettingRow label="Projetos">
        <ul className="flex flex-col">
          {config.projects.length === 0 && <li className="text-ink-muted">Nenhum projeto.</li>}
          {config.projects.map((p) => (
            <li key={p.id} className="flex min-h-[36px] items-center gap-3 border-b border-line">
              <span className="font-medium">{p.name}</span>
              <span className="text-xs text-ink-muted">{billing(p)}</span>
              {p.status === 'done' && <span className="text-xs text-ink-faint">concluído</span>}
              <span className="flex-1" />
              <Button size="sm" variant="ghost" onClick={() => setEditing(p)}>
                Editar
              </Button>
            </li>
          ))}
        </ul>
        <Button size="sm" className="mt-2" icon={<Plus size={13} />} onClick={() => void createProject()}>
          Novo projeto
        </Button>
      </SettingRow>
      <SettingRow
        label="Relatório (PDF)"
        action={
          <Button size="sm" onClick={() => setDialog('branding')}>
            Editar
          </Button>
        }
      >
        <span className="font-mono font-semibold">{branding.brand}</span>
        <span className="text-ink-muted">
          {' '}
          ·{' '}
          {[branding.name, branding.document, branding.email].filter(Boolean).join(' · ') ||
            'nome, CNPJ e e-mail não preenchidos'}
        </span>
      </SettingRow>
      <SettingRow
        label="Claude (MCP)"
        action={
          <Button size="sm" onClick={() => setDialog('mcp')} disabled={!mcp}>
            Como conectar
          </Button>
        }
      >
        {mcp?.lastSeenAt ? (
          <Status tone="ok">usado {relativeTime(mcp.lastSeenAt)}</Status>
        ) : (
          <Status tone="muted">ainda não conectado</Status>
        )}
      </SettingRow>
      {editing && (
        <ProjectDialog
          project={config.projects.find((p) => p.id === editing.id) ?? editing}
          onClose={() => setEditing(null)}
        />
      )}
      {dialog === 'branding' && <BrandingDialog branding={branding} onClose={() => setDialog(null)} />}
      {dialog === 'mcp' && mcp && <McpDialog mcp={mcp} onClose={() => setDialog(null)} />}
    </div>
  )
}
