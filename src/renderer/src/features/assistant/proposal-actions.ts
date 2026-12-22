import type { LocalChange, OpenTarget } from '@shared/assistant'
import { AREA_FOLDER, LIBRARY_AREAS } from '@shared/library'
import { useNav } from '@/app/nav-store'
import { openSnippets, useSnippets } from '@/features/code'
import { useTasks } from '@/features/focus'

/** Texto do botão "Abrir" de cada destino. */
export function openLabel(target: OpenTarget): string {
  switch (target.type) {
    case 'library': {
      const top = target.path.split('/')[0]?.toLowerCase()
      const area = LIBRARY_AREAS.find((a) => AREA_FOLDER[a].toLowerCase() === top)
      const names: Record<string, string> = {
        notas: 'Abrir nas Notas',
        wiki: 'Abrir na Wiki',
        docs: 'Abrir no Docs',
        codigo: 'Abrir no Código',
        diagramas: 'Abrir nos Diagramas',
        xml: 'Abrir no XML',
        http: 'Abrir no HTTP',
        sql: 'Abrir no SQL',
      }
      return (area && names[area]) || 'Abrir'
    }
    case 'hours':
      return 'Abrir nas Horas'
    case 'proposals':
      return 'Abrir nas Propostas'
    case 'snippets':
      return 'Abrir no Código'
    case 'focus':
      return 'Abrir no Foco'
  }
}

/** Leva para a tela (e o arquivo) onde a mudança aparece. */
export function openTarget(target: OpenTarget): void {
  const nav = useNav.getState()
  switch (target.type) {
    case 'library': {
      const [top, ...rest] = target.path.split('/')
      const area = LIBRARY_AREAS.find((a) => AREA_FOLDER[a].toLowerCase() === top?.toLowerCase())
      if (area && rest.length > 0) nav.openFile(area, rest.join('/'))
      return
    }
    case 'hours':
      return nav.go('hours')
    case 'proposals':
      return nav.go('proposals')
    case 'snippets':
      return openSnippets()
    case 'focus':
      return nav.go('focus')
  }
}

export interface LocalResult {
  summary: string
  /** Id criado (snippet ou tarefa), para desfazer. */
  createdId?: string
  undo?: () => string
}

/** Aplica, aqui na interface, as mudanças que moram nos stores do app (snippets e tarefas). */
export function applyLocal(change: LocalChange): LocalResult {
  switch (change.type) {
    case 'snippet-add': {
      const store = useSnippets.getState()
      store.add({ title: change.title, category: change.category, code: change.code, desc: change.desc })
      const id = useSnippets.getState().custom[0]?.id
      return {
        summary: `Snippet adicionado em ${change.category}`,
        createdId: id,
        undo: () => {
          if (id) useSnippets.getState().remove(id)
          return 'Snippet retirado'
        },
      }
    }
    case 'snippet-edit': {
      const before = useSnippets.getState().custom.find((s) => s.id === change.id)
      if (!before) throw new Error('Esse snippet não existe mais.')
      const { id, type: _type, ...patch } = change
      useSnippets.getState().update(id, patch)
      return {
        summary: `Snippet “${patch.title ?? before.title}” alterado`,
        undo: () => {
          useSnippets.getState().update(id, {
            title: before.title,
            category: before.category,
            code: before.code,
            desc: before.desc,
          })
          return 'O snippet voltou ao que era'
        },
      }
    }
    case 'snippet-delete': {
      const state = useSnippets.getState()
      const before = state.custom.find((s) => s.id === change.id)
      state.remove(change.id)
      return {
        summary: 'Snippet apagado',
        undo: () => {
          if (before) useSnippets.setState({ custom: [before, ...useSnippets.getState().custom] })
          else
            useSnippets.setState({
              hiddenBuiltins: useSnippets.getState().hiddenBuiltins.filter((h) => h !== change.id),
            })
          return 'O snippet voltou'
        },
      }
    }
    case 'task-add': {
      useTasks.getState().add(change.text, change.priority, change.tags)
      const id = useTasks.getState().tasks[0]?.id
      return {
        summary: 'Tarefa criada no Foco',
        createdId: id,
        undo: () => {
          if (id) useTasks.getState().remove(id)
          return 'Tarefa retirada'
        },
      }
    }
    case 'task-done': {
      const task = useTasks.getState().tasks.find((t) => t.id === change.id)
      if (!task) throw new Error('Essa tarefa não existe mais.')
      if (!task.done) useTasks.getState().toggle(change.id)
      return {
        summary: `Tarefa “${task.text}” marcada como feita`,
        undo: () => {
          if (useTasks.getState().tasks.find((t) => t.id === change.id)?.done)
            useTasks.getState().toggle(change.id)
          return 'A tarefa voltou para abertas'
        },
      }
    }
  }
}
