import { useRef, useState } from 'react'
import { ImageUp } from 'lucide-react'
import { MAX_LOGO_BYTES, canBeWindowIcon, isLogoDataUrl, type BrandMode } from '@shared/brand'
import { useNav } from '@/app/nav-store'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { AppLogo } from '@/platform/appearance/AppLogo'
import { useBrand, useReportBrand } from '@/platform/appearance/brand-store'

const INPUT =
  'h-8 w-full max-w-[320px] rounded-lg border border-line bg-surface-1 px-2.5 text-[13px] outline-hidden focus:border-ink-faint'

const readAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

/** Ajustes → Aparência → Logo do app. */
export function LogoSettings() {
  const brand = useBrand()
  const report = useReportBrand()
  const [error, setError] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)

  const choose = async (f: File | undefined) => {
    setError(null)
    if (!f) return
    if (f.size > MAX_LOGO_BYTES)
      return setError(`A imagem tem ${Math.round(f.size / 1024)} KB; o limite é 300 KB.`)
    const url = await readAsDataUrl(f)
    if (!isLogoDataUrl(url)) return setError('Use PNG, JPG, WEBP ou SVG.')
    brand.update({ mode: 'image', image: url, useAsIcon: brand.useAsIcon && canBeWindowIcon(url) })
  }

  const OPTIONS: Array<[BrandMode, string, string]> = [
    [
      'report',
      'Marca do relatório',
      report ? `“${report}”, a mesma do PDF das Horas` : 'A mesma do PDF das Horas',
    ],
    ['text', 'Texto', 'O que vier depois do último ponto fica na cor de destaque'],
    ['image', 'Imagem', 'PNG, JPG, WEBP ou SVG, até 300 KB'],
  ]

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-xs font-semibold text-ink-faint">Logo do app</h3>
      <div className="flex flex-wrap items-start gap-6">
        <div role="radiogroup" aria-label="Logo do app" className="flex flex-col gap-2">
          {OPTIONS.map(([id, label, hint]) => (
            <label key={id} className="flex cursor-pointer items-start gap-2">
              <input
                type="radio"
                name="brand-mode"
                className="mt-1 accent-[rgb(var(--accent))]"
                checked={brand.mode === id}
                disabled={id === 'image' && !brand.image}
                onChange={() => brand.update({ mode: id })}
              />
              <span>
                {label}
                <span className="block text-xs text-ink-faint">{hint}</span>
              </span>
            </label>
          ))}
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-ink-faint">Como fica no menu</span>
          <div className="w-[216px] rounded-xl border border-line bg-surface-1 py-2.5">
            <AppLogo />
          </div>
        </div>
      </div>

      {brand.mode === 'report' && (
        <p className="text-xs text-ink-faint">
          Para mudar essa marca, edite a{' '}
          <button
            type="button"
            className="text-hue hover:underline"
            onClick={() => useNav.getState().go('hours')}
          >
            marca do relatório nas Horas
          </button>
          . Ela também vai no PDF.
        </p>
      )}
      {brand.mode === 'text' && (
        <input
          aria-label="Texto da logo"
          value={brand.text}
          maxLength={40}
          placeholder="joao.dev"
          onChange={(e) => brand.update({ text: e.target.value })}
          className={cn(INPUT, 'font-mono')}
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={file}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          aria-label="Arquivo da imagem da logo"
          className="hidden"
          onChange={(e) => {
            void choose(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        <Button size="sm" icon={<ImageUp size={13} />} onClick={() => file.current?.click()}>
          {brand.image ? 'Trocar imagem…' : 'Escolher imagem…'}
        </Button>
        {brand.image && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              brand.update({ image: null, mode: brand.mode === 'image' ? 'report' : brand.mode })
            }
          >
            Remover imagem
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
      {brand.mode === 'image' && (
        <div className="flex flex-col gap-2">
          <input
            aria-label="Texto ao lado da imagem"
            value={brand.caption}
            maxLength={40}
            placeholder="Texto ao lado da imagem (opcional)"
            onChange={(e) => brand.update({ caption: e.target.value })}
            className={INPUT}
          />
          <label className={cn('flex items-center gap-2', !canBeWindowIcon(brand.image) && 'opacity-50')}>
            <input
              type="checkbox"
              className="accent-[rgb(var(--accent))]"
              checked={brand.useAsIcon}
              disabled={!canBeWindowIcon(brand.image)}
              onChange={(e) => brand.update({ useAsIcon: e.target.checked })}
            />
            Usar também como ícone da janela e da bandeja
            {!canBeWindowIcon(brand.image) && <span className="text-xs text-ink-faint">(só PNG ou JPG)</span>}
          </label>
        </div>
      )}
    </div>
  )
}
