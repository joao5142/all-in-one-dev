import { toast } from '@/lib/toast'

export async function copyText(text: string, label = 'Copiado'): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(label)
  } catch {
    toast.error('Não foi possível copiar.')
  }
}
