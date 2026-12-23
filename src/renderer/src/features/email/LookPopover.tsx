import { useEffect, useRef } from 'react'
import { ImageUp, Server } from 'lucide-react'
import type { EmailAccount } from '@shared/email'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { toast } from '@/lib/toast'
import { AccountMark } from './AccountMark'
import { ACCOUNT_COLORS } from './account-look'
import { ACCOUNT_ICONS, readLogo, useEmailPrefs } from './email-prefs'
import { useAccountColor } from './useAccountColor'

const WIDTH = 348

/** Ícone e cor da conta. Cada escolha já aparece na hora. */
export function LookPopover({
  account,
  x,
  y,
  onClose,
  onServer,
}: {
  account: EmailAccount
  x: number
  y: number
  onClose: () => void
  onServer: () => void
}) {
  const look = useEmailPrefs((s) => s.looks[account.id])
  const box = useRef<HTMLDivElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const { setLook } = useEmailPrefs.getState()
  const color = useAccountColor(account.id)

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    box.current?.focus()
    return () => before?.focus?.()
  }, [])

  const chooseLogo = async (picked: File | undefined) => {
    if (!picked) return
    try {
      setLook(account.id, { image: await readLogo(picked), icon: undefined })
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <div
      className="fixed inset-0 z-50"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        onClose()
      }}
    >
      <div
        ref={box}
        role="dialog"
        aria-label={`Personalizar ${account.label || account.email}`}
        tabIndex={-1}
        style={{ left: Math.max(8, Math.min(x, window.innerWidth - WIDTH - 12)), top: y, width: WIDTH }}
        className="absolute flex flex-col gap-4 rounded-2xl border border-line bg-surface-1 p-5 shadow-2xl outline-none"
      >
        <div className="flex items-center gap-3">
          <AccountMark account={account} size="lg" />
          <div className="min-w-0">
            <div className="truncate text-[15px] font-semibold">{account.label || account.email}</div>
            {account.label && <div className="truncate text-xs text-ink-muted">{account.email}</div>}
          </div>
        </div>

        <section>
          <h3 className="pb-2 text-xs font-semibold text-ink-muted">Ícone</h3>
          <div className="grid grid-cols-7 gap-2">
            {Object.entries(ACCOUNT_ICONS).map(([id, { label, icon: Icon }]) => {
              const on = !look?.image && look?.icon === id
              return (
                <button
                  key={id}
                  type="button"
                  aria-label={label}
                  aria-pressed={on}
                  title={label}
                  onClick={() => setLook(account.id, { icon: id, image: undefined })}
                  style={
                    on
                      ? {
                          borderColor: `color-mix(in srgb, ${color} 75%, rgb(var(--ink)))`,
                          color: `color-mix(in srgb, ${color} 60%, rgb(var(--ink)))`,
                        }
                      : undefined
                  }
                  className={cn(
                    'flex h-9 w-9 items-center justify-center rounded-[10px] border-2 bg-surface-2',
                    !on && 'border-transparent text-ink-muted hover:text-ink',
                  )}
                >
                  <Icon size={18} />
                </button>
              )
            })}
          </div>
          <div className="flex gap-2 pt-3">
            <Button icon={<ImageUp size={14} />} onClick={() => file.current?.click()}>
              Usar a logo
            </Button>
            <Button
              aria-pressed={!look?.icon && !look?.image}
              onClick={() => setLook(account.id, { icon: undefined, image: undefined })}
            >
              Usar letra
            </Button>
            <input
              ref={file}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              aria-label="Arquivo da logo da conta"
              className="hidden"
              onChange={(e) => {
                void chooseLogo(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </div>
        </section>

        <section>
          <h3 className="pb-2 text-xs font-semibold text-ink-muted">Cor</h3>
          <div className="flex gap-1.5">
            {ACCOUNT_COLORS.map((c, i) => (
              <button
                key={c.color}
                type="button"
                aria-label={c.label}
                aria-pressed={c.color === color}
                title={c.label}
                onClick={() => setLook(account.id, { color: i })}
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-full border-2',
                  c.color === color ? 'border-ink' : 'border-transparent hover:border-line',
                )}
              >
                <span className="h-[22px] w-[22px] rounded-full" style={{ background: c.color }} />
              </button>
            ))}
          </div>
        </section>

        <div className="flex justify-between gap-2">
          <Button variant="ghost" icon={<Server size={14} />} onClick={onServer}>
            Nome, servidor e senha
          </Button>
          <Button variant="primary" onClick={onClose}>
            Pronto
          </Button>
        </div>
      </div>
    </div>
  )
}
