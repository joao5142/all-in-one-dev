import { addDays, isoDay, type Proposal } from '@shared/proposals'
import { useNav } from '@/app/nav-store'
import { confirm } from '@/components/ui/dialogs'
import { useHours } from '@/features/hours'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { toast } from '@/lib/toast'
import { reminderLink } from './proposal-view'
import { useProposals } from './proposals-store'

/** Os passos de uma proposta: os mesmos na lista e na folha. */

export const markSent = (p: Proposal): void => {
  useProposals.getState().patch(p.id, { status: 'sent' })
  toast.action('Marcada como enviada', 'Desfazer', () =>
    useProposals.getState().patch(p.id, { status: p.status }),
  )
}

export const markRejected = (p: Proposal): void => {
  useProposals.getState().patch(p.id, { status: 'rejected' })
  toast.action('Marcada como recusada', 'Desfazer', () =>
    useProposals.getState().patch(p.id, { status: p.status }),
  )
}

export const backToDraft = (p: Proposal): void => useProposals.getState().patch(p.id, { status: 'draft' })

export const renew = (p: Proposal, today: string): void =>
  useProposals.getState().patch(p.id, { validUntil: addDays(today, 30) })

/** Abre no programa de e-mail a mensagem já escrita: quem confere e envia é a pessoa. */
export const remind = (p: Proposal): void => void window.open(reminderLink(p))

export async function approve(p: Proposal): Promise<void> {
  const ok = await confirm({
    title: 'O cliente aprovou?',
    message:
      'A proposta fica travada como foi aceita e uma cópia do PDF vai para Propostas/PDF, dentro da biblioteca.',
    confirmLabel: 'Aprovou',
  })
  if (!ok) return
  try {
    const approvedAt = isoDay(new Date())
    const approvedPdf = await api.proposals.archivePdf({ ...p, status: 'approved', approvedAt })
    useProposals.getState().patch(p.id, { status: 'approved', approvedPdf, approvedAt })
    await useProposals.getState().flush()
  } catch (err) {
    toast.error(errorMessage(err))
  }
}

export async function createProject(p: Proposal): Promise<void> {
  // Por hora vira projeto por hora; valor fechado vira "só registro" guardando as horas para consulta.
  const project = await useHours
    .getState()
    .saveProject(
      p.billing === 'hourly'
        ? { name: p.title, client: p.client, billing: 'hourly', hourlyRate: p.hourlyRate }
        : { name: p.title, client: p.client, billing: 'log', trackHours: true },
    )
  if (!project) return
  useProposals.getState().patch(p.id, { hoursProjectId: project.id })
  toast.success(`Projeto "${project.name}" criado nas Horas.`)
}

export async function openProject(p: Proposal): Promise<void> {
  if (p.hoursProjectId) await useHours.getState().selectProject(p.hoursProjectId)
  useNav.getState().go('hours')
}

export async function exportPdf(p: Proposal): Promise<void> {
  try {
    await useProposals.getState().flush()
    const saved = await api.proposals.exportPdf(p)
    if (saved) toast.success(`PDF salvo em ${saved}`)
  } catch (err) {
    toast.error(errorMessage(err))
  }
}

export async function removeProposal(p: Proposal): Promise<void> {
  const ok = await confirm({
    title: `Excluir a proposta "${p.title || p.number}"?`,
    message: 'Ela sai da lista. O PDF já gerado e o projeto nas Horas (se houver) continuam onde estão.',
    confirmLabel: 'Excluir',
    danger: true,
  })
  if (ok) useProposals.getState().remove(p.id)
}
