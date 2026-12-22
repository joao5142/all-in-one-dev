import { renderMarkdown } from '@/lib/markdown'
import { cn } from '@/lib/cn'

/**
 * Texto escrito por um modelo, em Markdown. Sempre no modo "não confiável":
 * links e imagens para fora viram texto, sem clique (ver lib/markdown.ts).
 */
export function ModelText({ text, className }: { text: string; className?: string }) {
  return (
    <div
      className={cn(
        'report-md min-w-0 leading-relaxed [overflow-wrap:anywhere] *:mb-2 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-surface-1 [&_pre]:font-mono [&_pre]:text-xs',
        className,
      )}
      // HTML sanitizado pelo DOMPurify em renderMarkdown.
      dangerouslySetInnerHTML={{ __html: renderMarkdown(text, { untrusted: true }) }}
    />
  )
}
