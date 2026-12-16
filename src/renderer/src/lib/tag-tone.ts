/** Quantos tons de tag existem (classes `.tag-tone-0` a `.tag-tone-6` em globals.css). */
export const TAG_TONES = 7

/**
 * Tom de uma tag, sempre o mesmo para o mesmo nome (sem diferenciar maiúsculas
 * nem o "#"), para que #backend tenha a mesma cor nas Notas e no Foco.
 */
export function tagTone(name: string): number {
  let x = 0
  for (const ch of name.trim().replace(/^#/, '').toLowerCase()) x = (x * 30 + ch.charCodeAt(0)) >>> 0
  return x % TAG_TONES
}
