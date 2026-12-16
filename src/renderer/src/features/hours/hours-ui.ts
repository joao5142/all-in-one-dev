import { parseDuration, parseMoney } from '@shared/hours'
import { prompt } from '@/components/ui/dialogs'
import { toast } from '@/lib/toast'
import { api } from '@/lib/api'
import { useHours } from './hours-store'
import { errorMessage } from '@/lib/errors'

/**
 * Lê um campo de horas digitado ("1:30", "1h30", "1,5").
 * `null` = vazio; `undefined` = texto inválido (o usuário já foi avisado).
 */
export function readDuration(text: string): number | null | undefined {
  try {
    return parseDuration(text)
  } catch (err) {
    toast.error(errorMessage(err))
    return undefined
  }
}

/** Lê um campo de dinheiro ("1.968,50"). Mesma convenção de `readDuration`. */
export function readMoney(text: string): number | null | undefined {
  try {
    return parseMoney(text)
  } catch (err) {
    toast.error(errorMessage(err))
    return undefined
  }
}

/** 82 -> "82,00" (para preencher campos de valor). */
export function moneyField(value: number | null): string {
  return value === null ? '' : value.toFixed(2).replace('.', ',')
}

/** Gera o PDF do mês e avisa o resultado. Devolve `true` se salvou. */
export async function exportMonthPdf(projectId: string, month: string): Promise<boolean> {
  try {
    const path = await api.hours.exportPdf(projectId, month)
    if (path) toast.success(`PDF salvo em ${path}`)
    return path !== null
  } catch (err) {
    toast.error(errorMessage(err))
    return false
  }
}

/** Pergunta o nome e cria um projeto nas Horas (já selecionado). */
export async function createProject(): Promise<void> {
  const name = await prompt({
    title: 'Novo projeto',
    label: 'Nome do projeto',
    confirmLabel: 'Criar',
    validate: (v) => (v.trim() ? null : 'Informe um nome.'),
  })
  if (name) await useHours.getState().saveProject({ name })
}
