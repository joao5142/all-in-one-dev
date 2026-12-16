/** Peças comuns dos utilitários. */

/** Campo de uma linha (largura total). */
export const INPUT =
  'h-[34px] w-full rounded-lg border border-line bg-surface-1 px-2.5 font-mono text-[13px] outline-hidden focus:border-ink-faint'

/** Caixa de texto de várias linhas (largura total). */
export const AREA =
  'min-h-[110px] w-full resize-y rounded-lg border border-line bg-surface-1 px-3 py-2 font-mono text-[12.5px] leading-relaxed outline-hidden focus:border-ink-faint'

/** Roda a conta e devolve o resultado ou a mensagem de erro, sem derrubar a tela. */
export function attempt<T>(fn: () => T): { ok: true; value: T } | { ok: false; error: string } {
  try {
    return { ok: true, value: fn() }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}
