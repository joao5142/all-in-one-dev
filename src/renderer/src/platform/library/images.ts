import { useEffect, useRef, type DragEvent } from 'react'
import { IMAGE_EXTENSIONS, baseName, extOf, parentOf, type LibraryArea } from '@shared/library'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { toast } from '@/lib/toast'
import { useLibrary } from './library-store'

export const isImageFile = (path: string): boolean =>
  (IMAGE_EXTENSIONS as readonly string[]).includes(extOf(path).toLowerCase())

/**
 * Onde guardar a imagem de uma nota: a pasta do mesmo cofre que já tem mais imagens (a que o
 * Obsidian usa), ou `anexos/` ao lado da nota se ainda não há nenhuma.
 */
export function imageFolderFor(note: string, files: string[]): string {
  const vault = note.includes('/') ? `${note.split('/')[0]}/` : ''
  const count = new Map<string, number>()
  for (const f of files) {
    if (!isImageFile(f) || !(vault ? f.startsWith(vault) : true)) continue
    count.set(parentOf(f), (count.get(parentOf(f)) ?? 0) + 1)
  }
  const best = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]
  if (best) return best[0]
  return [parentOf(note), 'anexos'].filter(Boolean).join('/')
}

const pad = (n: number): string => String(n).padStart(2, '0')
/** "Pasted image 20261223223600.png": o nome que o Obsidian dá, para os dois conviverem na mesma pasta. */
export function pastedName(file: Pick<File, 'name' | 'type'>, now = new Date()): string {
  const ext = extOf(file.name) || file.type.split('/')[1]?.replace('jpeg', 'jpg').replace(/\+.*/, '') || 'png'
  const stamp =
    now.getFullYear() +
    [now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds()].map(pad).join('')
  return `Pasted image ${stamp}.${ext}`
}

/** Numa lista, a data diz mais que "Pasted image 2026…", que corta e fica igual em todas. */
export function pastedLabel(name: string): string | undefined {
  const m = /^Pasted image (\d{4})(\d\d)(\d\d)(\d\d)(\d\d)\d\d\.\w+$/.exec(name)
  return m ? `Print ${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : undefined
}

/** Um print chega como "image.png"; um arquivo copiado ou arrastado tem nome próprio. */
const isScreenshot = (file: File): boolean => !file.name || /^image\.\w+$/i.test(file.name)

/** Grava as imagens e devolve os caminhos. O que falhar é avisado. */
export async function saveImages(area: LibraryArea, folder: string, images: File[]): Promise<string[]> {
  const saved: string[] = []
  for (const file of images) {
    const name = isScreenshot(file) ? pastedName(file) : baseName(file.name)
    try {
      saved.push(await api.library.saveAsset(area, folder, name, new Uint8Array(await file.arrayBuffer())))
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }
  if (saved.length) {
    await useLibrary.getState().refresh(area)
    // Diz onde foi parar: o nome sozinho, no Markdown, não conta em que pasta está.
    toast.action(
      `${saved.length === 1 ? 'Imagem salva' : `${saved.length} imagens salvas`} em ${folder}`,
      'Abrir pasta',
      () => void api.library.reveal(area, saved[0]!),
    )
  }
  return saved
}

const imagesIn = (data: DataTransfer | null): File[] =>
  [...(data?.files ?? [])].filter((f) => f.type.startsWith('image/'))

/**
 * Imagem colada (um print, por exemplo) ou arrastada para a tela. Colar vale na tela toda, sem
 * precisar clicar no texto antes; texto copiado de uma planilha, que vem com uma imagem junto, segue
 * como texto. Devolve o que a área de soltar precisa.
 */
export function useImageDrop(enabled: boolean, onImages: (images: File[]) => void) {
  const latest = useRef(onImages)
  latest.current = onImages
  useEffect(() => {
    if (!enabled) return
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest?.('dialog, input, textarea')) return
      const images = imagesIn(e.clipboardData)
      if (!images.length || e.clipboardData?.getData('text/plain').trim()) return
      e.preventDefault()
      e.stopPropagation()
      latest.current(images)
    }
    // Na captura: antes do editor, que trataria o colar como um texto vazio.
    window.addEventListener('paste', onPaste, true)
    return () => window.removeEventListener('paste', onPaste, true)
  }, [enabled])
  return {
    onDragOverCapture: (e: DragEvent) => {
      if ([...e.dataTransfer.items].some((i) => i.kind === 'file' && i.type.startsWith('image/')))
        e.preventDefault()
    },
    onDropCapture: (e: DragEvent) => {
      const images = imagesIn(e.dataTransfer)
      if (!images.length) return
      e.preventDefault()
      e.stopPropagation()
      latest.current(images)
    },
  }
}

/** O que está na área de transferência, para o "Colar" do menu. */
export async function readClipboard(): Promise<{ text: string; images: File[] }> {
  const text = await navigator.clipboard.readText().catch(() => '')
  if (text) return { text, images: [] }
  const images: File[] = []
  for (const item of await navigator.clipboard.read().catch(() => [])) {
    const type = item.types.find((t) => t.startsWith('image/'))
    if (type) images.push(new File([await item.getType(type)], `image.${type.split('/')[1]}`, { type }))
  }
  return { text: '', images }
}
