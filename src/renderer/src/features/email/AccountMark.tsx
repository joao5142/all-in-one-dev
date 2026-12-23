import type { EmailAccount } from '@shared/email'
import { cn } from '@/lib/cn'
import { ACCOUNT_ICONS, useEmailPrefs } from './email-prefs'
import { useAccountColor } from './useAccountColor'

const SIZES = {
  xs: { box: 'h-[17px] w-[17px] rounded-[6px] text-[9px]', glyph: 10 },
  sm: { box: 'h-5 w-5 rounded-[6px] text-[10px]', glyph: 12 },
  md: { box: 'h-[26px] w-[26px] rounded-lg text-xs', glyph: 15 },
  lg: { box: 'h-11 w-11 rounded-xl text-xl', glyph: 24 },
}

/** O selo da conta: a logo, o ícone ou a primeira letra, na cor dela. */
export function AccountMark({
  account,
  size,
  className,
}: {
  account: EmailAccount
  size: keyof typeof SIZES
  className?: string
}) {
  const look = useEmailPrefs((s) => s.looks[account.id])
  const color = useAccountColor(account.id)
  const Icon = look?.icon ? ACCOUNT_ICONS[look.icon]?.icon : undefined
  const { box, glyph } = SIZES[size]
  return (
    <span
      aria-hidden="true"
      style={look?.image ? undefined : { background: color }}
      className={cn(
        'flex flex-none items-center justify-center overflow-hidden font-semibold text-white',
        box,
        className,
      )}
    >
      {look?.image ? (
        <img src={look.image} alt="" className="h-full w-full object-contain" />
      ) : Icon ? (
        <Icon size={glyph} strokeWidth={2} />
      ) : (
        (account.label || account.email).slice(0, 1).toUpperCase()
      )}
    </span>
  )
}
