import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { renderMermaid, type MermaidResult } from '@/lib/mermaid'
import { cn } from '@/lib/cn'

interface MermaidViewProps {
  code: string
  /** Espera o usuário parar de digitar antes de desenhar (ms). */
  delay?: number
  /** Zoom (1 = tamanho natural). */
  scale?: number
  className?: string
  /** Tamanho natural do desenho (em vez de caber na largura disponível). */
  natural?: boolean
  /** Avisa o resultado (erro ou tipo do diagrama) para quem mostra o rodapé. */
  onResult?: (result: MermaidResult) => void
}

/**
 * Desenha um diagrama Mermaid. Em caso de erro, mantém o último desenho que
 * deu certo (para a tela não piscar enquanto se digita) e avisa o erro.
 */
export function MermaidView({ code, delay = 0, scale, natural, className, onResult }: MermaidViewProps) {
  const [svg, setSvg] = useState('')
  const [error, setError] = useState<string | null>(null)
  const theme = useHtmlTheme()
  const boxRef = useRef<HTMLDivElement>(null)
  const onResultRef = useRef(onResult)
  onResultRef.current = onResult

  useEffect(() => {
    let alive = true
    const timer = window.setTimeout(() => {
      void renderMermaid(code).then((result) => {
        if (!alive) return
        onResultRef.current?.(result)
        if (result.ok) {
          setSvg(result.svg)
          setError(null)
        } else setError(result.error)
      })
    }, delay)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [code, delay, theme])

  // O Mermaid desenha com largura 100% e um max-width; no tamanho natural, usa o max-width como largura.
  useLayoutEffect(() => {
    const el = boxRef.current?.querySelector('svg')
    if (!natural || !el) return
    const max = parseFloat(el.style.maxWidth)
    if (max > 0) {
      el.style.width = `${max}px`
      el.style.maxWidth = 'none'
    }
  }, [svg, natural])

  if (!svg && error)
    return (
      <div
        role="alert"
        className={cn('rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-danger', className)}
      >
        Diagrama Mermaid com erro: {error}
      </div>
    )
  return (
    <div
      ref={boxRef}
      className={cn('mermaid-view', natural && 'mermaid-natural', className)}
      style={scale !== undefined ? { zoom: scale } : undefined}
      // SVG gerado pelo Mermaid com securityLevel "strict" (sem scripts).
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}

/** Tema aplicado agora no <html> (muda com o tema do app e com "seguir o sistema"). */
function useHtmlTheme(): string {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme ?? '')
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(document.documentElement.dataset.theme ?? ''))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])
  return theme
}
