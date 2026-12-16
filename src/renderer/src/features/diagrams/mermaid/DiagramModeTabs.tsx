import { Tabs } from '@/components/ui/Tabs'
import { useMermaid, type DiagramMode } from './mermaid-store'

/** Abas de Diagramas: banco de dados (SQL/DBML) e Mermaid. */
export function DiagramModeTabs() {
  const mode = useMermaid((s) => s.mode)
  return (
    <Tabs<DiagramMode>
      value={mode}
      onChange={(m) => {
        void useMermaid.getState().flush()
        useMermaid.getState().setMode(m)
      }}
      items={[
        { id: 'db', label: 'Banco de dados (SQL · DBML)' },
        { id: 'mermaid', label: 'Mermaid' },
      ]}
    />
  )
}
