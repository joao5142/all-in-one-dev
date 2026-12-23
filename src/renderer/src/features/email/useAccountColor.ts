import { useMemo } from 'react'
import { ACCOUNT_COLORS, accountColors } from './account-look'
import { useEmailPrefs } from './email-prefs'
import { useEmail } from './email-store'

export function useAccountColors(): Record<string, string> {
  const accounts = useEmail((s) => s.accounts)
  const looks = useEmailPrefs((s) => s.looks)
  return useMemo(() => accountColors(accounts ?? [], looks), [accounts, looks])
}

export function useAccountColor(id: string): string {
  return useAccountColors()[id] ?? ACCOUNT_COLORS[0]!.color
}
