import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNav } from '@/app/nav-store'

/** Distância do fim (px) que ainda conta como "no fim". */
const END_SLACK = 80

/**
 * Rolagem do chat como em qualquer mensageiro: abre na última mensagem, desce
 * sozinha quando chega texto novo e para de descer se você subir para ler
 * (aí aparece "Ir para o fim"). Mandar uma mensagem volta para o fim.
 */
export function useStickToEnd(chatId: string | null, count: number) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const [atEnd, setAtEnd] = useState(true)
  const visible = useNav((s) => s.tool === 'assistant')

  const toEnd = () => {
    const el = scrollerRef.current
    if (!el) return
    stick.current = true
    setAtEnd(true)
    el.scrollTop = el.scrollHeight
  }

  // Abriu outra conversa, voltou para o Assistente ou entrou mensagem nova: vai para o fim.
  useLayoutEffect(() => {
    if (visible) toEnd()
  }, [chatId, visible, count])

  useEffect(() => {
    const el = scrollerRef.current
    const content = contentRef.current
    if (!el) return
    let lastTop = el.scrollTop
    const onScroll = () => {
      const end = el.scrollHeight - el.scrollTop - el.clientHeight < END_SLACK
      // Só deixa de acompanhar quando VOCÊ sobe: texto novo também afasta o fim, mas não sobe a rolagem.
      if (end) stick.current = true
      else if (el.scrollTop < lastTop - 1) stick.current = false
      lastTop = el.scrollTop
      setAtEnd(end || stick.current)
    }
    // O texto chega aos poucos: enquanto estiver no fim, acompanha o crescimento.
    const observer = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight
    })
    if (content) observer.observe(content)
    observer.observe(el)
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', onScroll)
    }
  }, [chatId])

  return { scrollerRef, contentRef, atEnd, toEnd }
}
