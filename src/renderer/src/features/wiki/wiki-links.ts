/** Abrir links e imagens entre notas da wiki. */
import { parentOf } from '@shared/library'
import { toast } from '@/lib/toast'
import { useLibrary } from '@/platform/library/library-store'
import { api } from '@/lib/api'
import { resolveWikiTarget } from '@/lib/wiki-markdown'
import { useWiki } from './wiki-store'

export const AREA = 'wiki'

/** Imagens já lidas do disco (data URL), para não reler a cada nota aberta. */
const assetCache = new Map<string, Promise<string>>()

export const loadAsset = (path: string): Promise<string> => {
  let p = assetCache.get(path)
  if (!p) {
    p = api.library.asset(AREA, path)
    p.catch(() => assetCache.delete(path))
    assetCache.set(path, p)
  }
  return p
}

/** Imagem da nota: https direto; do cofre, lida do disco (com cache). */
export async function resolveImage(target: string, from: string, files: string[]): Promise<string | null> {
  if (/^(https?:|data:)/i.test(target)) return target
  const path = resolveWikiTarget(target, from, files)
  if (!path) return null
  try {
    return await loadAsset(path)
  } catch {
    return null
  }
}

export async function followLink(
  target: string,
  heading: string | undefined,
  from: string,
  files: string[],
  newTab: boolean,
): Promise<void> {
  const wiki = useWiki.getState()
  if (!target) {
    // Link só com #Título: na própria nota.
    if (heading) {
      await wiki.open(from, { heading })
    }
    return
  }
  const resolved = resolveWikiTarget(target, from, files)
  if (resolved) {
    if (/\.md$/i.test(resolved)) return wiki.open(resolved, { newTab, heading })
    return void api.library.reveal(AREA, resolved)
  }
  // Como o Obsidian: link para nota que não existe cria a nota na mesma pasta.
  const name = target.split('/').pop()!.replace(/\.md$/i, '')
  const path = await useLibrary.getState().createFile(AREA, parentOf(from), `${name}.md`, `# ${name}\n\n`)
  if (path) {
    toast.success(`Nota "${name}" criada`)
    await wiki.open(path, { newTab })
    useWiki.getState().setMode('edit')
  }
}
