import { useEffect, useState } from 'react'
import { localDay } from '@/lib/time'

/** O dia de hoje; vira sozinho à meia-noite, com o app aberto. */
export function useToday(): string {
  const [today, setToday] = useState(() => localDay())
  useEffect(() => {
    const check = () => setToday(localDay())
    const timer = setInterval(check, 60_000)
    window.addEventListener('focus', check)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', check)
    }
  }, [])
  return today
}
