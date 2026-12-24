import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { Table, type MarkdownConfig } from '@lezer/markdown'
import { codeLanguages } from './languages'

/** O mesmo objeto, com o texto da linha sem os espaços do fim. */
const trimmed = <T extends { text: string }>(line: T): T =>
  Object.create(line, { text: { value: line.text.trimEnd() } }) as T

const base = Table.parseBlock![0]!

/**
 * O analisador do CodeMirror só aceita a linha `|---|---|` sem nenhum espaço no fim; com um espaço
 * a tabela inteira aparecia crua no Editar, embora a Leitura e o Obsidian a mostrem.
 */
const tables: MarkdownConfig = {
  parseBlock: [
    {
      name: 'Table',
      leaf(cx, leaf) {
        const parser = base.leaf!(cx, leaf)
        if (!parser) return null
        const next = parser.nextLine.bind(parser)
        let first = true
        parser.nextLine = (c, line, l) => {
          const divider = first
          first = false
          return next(c, divider ? trimmed(line) : line, l)
        }
        return parser
      },
      endLeaf: (cx, line, leaf) =>
        base.endLeaf!(
          Object.create(cx, { peekLine: { value: () => cx.peekLine().trimEnd() } }) as typeof cx,
          line,
          leaf,
        ),
    },
  ],
}

/** Markdown dos editores do app (Wiki, Docs e Notas), com as linguagens dos blocos de código. */
export const appMarkdown = () => markdown({ base: markdownLanguage, codeLanguages, extensions: tables })
