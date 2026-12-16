const normalize = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** Todas as palavras da busca aparecem no texto (sem diferenciar acentos e maiúsculas). */
export function matches(text: string, query: string): boolean {
  const hay = normalize(text)
  return normalize(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w))
}
