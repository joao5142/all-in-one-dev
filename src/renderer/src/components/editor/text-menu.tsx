import type { ReactNode } from 'react'
import { Bold, Braces, ClipboardPaste, ClipboardType, Code, Copy, ExternalLink, Heading, Highlighter, Image, Italic, Link, List, ListOrdered, ListTodo, Minus, Pilcrow, Quote, Scissors, SquareDashed, Strikethrough, SquarePlus, Table, Type, Workflow, Megaphone } from 'lucide-react' // prettier-ignore
import type { MenuEntry } from '@/components/ui/context-menu'
import { copyText } from '@/lib/clipboard'
import { toast } from '@/lib/toast'
import type { EditorApi } from './editor-api'

const S = 14
const item = (label: string, icon: ReactNode, onSelect: () => void, hint?: string): MenuEntry => ({
  label,
  icon,
  hint,
  onSelect,
})

const TABLE = '| |CURSOR| | Coluna 2 |\n| --- | --- |\n|  |  |'

interface EditorMenuOptions {
  editor: EditorApi
  /** Colar texto ou imagem. */
  paste: () => void
  /** Escolher uma imagem do computador. */
  pickImage?: () => void
  /** Entradas próprias da tela, no começo. */
  extra?: MenuEntry[]
}

/** O menu do botão direito num editor de Markdown, na ordem do Obsidian. */
export function editorMenu({ editor, paste, pickImage, extra = [] }: EditorMenuOptions): MenuEntry[] {
  const text = editor.selection()
  const pastePlain = () =>
    void navigator.clipboard
      .readText()
      .then(editor.insert)
      .catch(() => toast.error('Não consegui ler o que foi copiado.'))
  return [
    item('Adicionar link', <Link size={S} />, () => editor.insert(`[[${text}]]`)),
    item('Adicionar link externo', <ExternalLink size={S} />, () =>
      editor.insert(/^https?:\/\/\S+$/.test(text) ? `[](${text})` : `[${text}](https://)`),
    ),
    'separator',
    ...(extra.length ? [...extra, 'separator' as const] : []),
    {
      label: 'Formatar',
      icon: <Type size={S} />,
      items: [
        item('Negrito', <Bold size={S} />, () => editor.mark('**'), 'Ctrl+B'),
        item('Itálico', <Italic size={S} />, () => editor.mark('*'), 'Ctrl+I'),
        item('Tachado', <Strikethrough size={S} />, () => editor.mark('~~')),
        item('Marca-texto', <Highlighter size={S} />, () => editor.mark('==')),
        item('Código', <Code size={S} />, () => editor.mark('`')),
      ],
    },
    {
      label: 'Parágrafo',
      icon: <Pilcrow size={S} />,
      items: [
        ...([1, 2, 3, 4] as const).map((n) =>
          item(`Título ${n}`, <Heading size={S} />, () => editor.block(`h${n}`)),
        ),
        item('Texto', <Pilcrow size={S} />, () => editor.block('text')),
        'separator',
        item('Lista', <List size={S} />, () => editor.block('bullet')),
        item('Lista numerada', <ListOrdered size={S} />, () => editor.block('number')),
        item('Lista de tarefas', <ListTodo size={S} />, () => editor.block('task')),
        item('Citação', <Quote size={S} />, () => editor.block('quote')),
      ],
    },
    {
      label: 'Inserir',
      icon: <SquarePlus size={S} />,
      items: [
        ...(pickImage ? [item('Imagem…', <Image size={S} />, pickImage)] : []),
        item('Tabela', <Table size={S} />, () => editor.insertBlock(TABLE)),
        item('Destaque', <Megaphone size={S} />, () => editor.insertBlock('> [!info] Título\n> |CURSOR|')),
        item('Régua horizontal', <Minus size={S} />, () => editor.insertBlock('---')),
        'separator',
        item('Bloco de código', <Braces size={S} />, () => editor.insertBlock('```\n|CURSOR|\n```')),
        item('Diagrama Mermaid', <Workflow size={S} />, () =>
          editor.insertBlock('```mermaid\nflowchart LR\n  A[Início] --> B[Fim]|CURSOR|\n```'),
        ),
      ],
    },
    'separator',
    {
      label: 'Recortar',
      icon: <Scissors size={S} />,
      hint: 'Ctrl+X',
      disabled: !text,
      onSelect: () => void copyText(text, 'Recortado').then(editor.removeSelection),
    },
    {
      label: 'Copiar',
      icon: <Copy size={S} />,
      hint: 'Ctrl+C',
      disabled: !text,
      onSelect: () => void copyText(text),
    },
    item('Colar', <ClipboardPaste size={S} />, paste, 'Ctrl+V'),
    item('Colar como texto simples', <ClipboardType size={S} />, pastePlain),
    item('Selecionar tudo', <SquareDashed size={S} />, editor.selectAll, 'Ctrl+A'),
  ]
}

/** O menu do botão direito numa nota aberta para leitura. */
export function readerMenu(target: Element, root: Element, extra: MenuEntry[] = []): MenuEntry[] {
  const text = window.getSelection()?.toString() ?? ''
  const code = target.closest('pre')?.querySelector('code')?.textContent
  const link = target.closest('a')?.getAttribute('href') ?? ''
  return [
    {
      label: 'Copiar',
      icon: <Copy size={S} />,
      hint: 'Ctrl+C',
      disabled: !text,
      onSelect: () => void copyText(text),
    },
    ...(code
      ? [
          item(
            'Copiar o bloco de código',
            <Braces size={S} />,
            () => void copyText(code.replace(/\n$/, ''), 'Código copiado'),
          ),
        ]
      : []),
    ...(/^(https?:|mailto:)/i.test(link)
      ? [item('Copiar o endereço do link', <Link size={S} />, () => void copyText(link))]
      : []),
    item('Selecionar tudo', <SquareDashed size={S} />, () => window.getSelection()?.selectAllChildren(root)),
    ...(extra.length ? ['separator' as const, ...extra] : []),
  ]
}
