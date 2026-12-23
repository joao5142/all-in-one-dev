import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  Briefcase, Building2, CodeXml, Gamepad2, Globe, GraduationCap, Headset, Heart, MapPin, Plane, Receipt, Rocket,
  ShoppingBag, User, type LucideIcon,
} from 'lucide-react' // prettier-ignore
import { persistStorage } from '@/lib/persist-storage'
import type { AccountLook } from './account-look'
import type { SenderKind } from './email-logic'

export const ACCOUNT_ICONS: Record<string, { label: string; icon: LucideIcon }> = {
  'map-pin': { label: 'Mapa', icon: MapPin },
  plane: { label: 'Viagem', icon: Plane },
  code: { label: 'Código', icon: CodeXml },
  user: { label: 'Pessoa', icon: User },
  briefcase: { label: 'Trabalho', icon: Briefcase },
  building: { label: 'Empresa', icon: Building2 },
  headset: { label: 'Suporte', icon: Headset },
  gamepad: { label: 'Jogo', icon: Gamepad2 },
  'shopping-bag': { label: 'Loja', icon: ShoppingBag },
  receipt: { label: 'Contas', icon: Receipt },
  graduation: { label: 'Estudo', icon: GraduationCap },
  rocket: { label: 'Projeto', icon: Rocket },
  heart: { label: 'Família', icon: Heart },
  globe: { label: 'Site', icon: Globe },
}

interface EmailPrefs {
  looks: Record<string, AccountLook>
  /** Remetentes que a pessoa mudou de lado, pelo endereço em minúsculas. */
  senders: Record<string, SenderKind>
  setLook: (accountId: string, patch: AccountLook) => void
  forget: (accountId: string) => void
  setSender: (address: string, kind: SenderKind) => void
}

/** O que a pessoa escolheu na tela de E-mail. As mensagens continuam só na memória (email-store). */
export const useEmailPrefs = create<EmailPrefs>()(
  persist(
    (set, get) => ({
      looks: {},
      senders: {},
      setLook: (id, patch) => set({ looks: { ...get().looks, [id]: { ...get().looks[id], ...patch } } }),
      forget: (id) => {
        const { [id]: _gone, ...looks } = get().looks
        set({ looks })
      },
      setSender: (address, kind) => set({ senders: { ...get().senders, [address.toLowerCase()]: kind } }),
    }),
    { name: 'email-prefs', storage: persistStorage, version: 1 },
  ),
)

const LOGO_SIDE = 96

/** Reduz a imagem para um PNG quadrado e pequeno. Desenhar de novo também descarta qualquer script de um SVG. */
export async function readLogo(file: File): Promise<string> {
  if (file.size > 10 * 1024 * 1024) throw new Error('A imagem passa de 10 MB. Escolha uma menor.')
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Não deu para ler a imagem.'))
    reader.readAsDataURL(file)
  })
  const image = new Image()
  image.src = url
  try {
    await image.decode()
  } catch {
    throw new Error('Esta imagem não abriu. Use PNG, JPG, WEBP ou SVG.')
  }
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = LOGO_SIDE
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Não deu para preparar a imagem.')
  const width = image.naturalWidth || LOGO_SIDE
  const height = image.naturalHeight || LOGO_SIDE
  const scale = LOGO_SIDE / Math.max(width, height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(
    image,
    (LOGO_SIDE - width * scale) / 2,
    (LOGO_SIDE - height * scale) / 2,
    width * scale,
    height * scale,
  )
  return canvas.toDataURL('image/png')
}
