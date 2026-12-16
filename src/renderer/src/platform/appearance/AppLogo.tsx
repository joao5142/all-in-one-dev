import { APP_NAME, splitBrand } from '@shared/brand'
import { cn } from '@/lib/cn'
import { useBrand, useReportBrand } from './brand-store'

function Wordmark({ text, className }: { text: string; className?: string }) {
  const [head, tail] = splitBrand(text)
  return (
    <span className={cn('truncate font-mono text-[15px] font-bold tracking-tight', className)}>
      {head}
      <span className="text-accent">{tail}</span>
    </span>
  )
}

/** A logo do topo do menu: a marca do relatório das Horas, um texto ou uma imagem (Ajustes → Aparência). */
export function AppLogo({ className }: { className?: string }) {
  const { mode, text, image, caption } = useBrand()
  const report = useReportBrand()
  return (
    <div
      aria-label={`Logo: ${mode === 'image' ? caption || 'imagem' : (mode === 'text' ? text : report) || APP_NAME}`}
      title={APP_NAME}
      className={cn('flex h-8 min-w-0 items-center gap-2 px-3 pb-1 pt-0.5', className)}
    >
      {mode === 'image' && image ? (
        <>
          <img src={image} alt="" className="max-h-7 max-w-full flex-none object-contain" />
          {caption && <Wordmark text={caption} className="text-[14px]" />}
        </>
      ) : (
        <Wordmark text={(mode === 'text' ? text : report) || APP_NAME} />
      )}
    </div>
  )
}
