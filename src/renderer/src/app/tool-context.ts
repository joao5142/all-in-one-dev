import { createContext, useContext } from 'react'
import type { ToolDef } from './tools'

/** A ferramenta em que um componente está (o cabeçalho usa para o selo colorido). */
export const ToolContext = createContext<ToolDef | null>(null)

export const useCurrentTool = (): ToolDef | null => useContext(ToolContext)
