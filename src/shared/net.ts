/**
 * "É este computador?" num lugar só. Usado pelas travas de segurança: http sem
 * criptografia, banco sem SSL e links só são aceitos quando o destino é este
 * computador (loopback). Nomes como "*.localhost" ficam de fora de propósito:
 * nem todo sistema garante que eles apontam para cá.
 */

/** localhost, 127.x.x.x ou ::1 (com ou sem colchetes). */
export function isLoopbackHost(host: string): boolean {
  const h = host.trim().toLowerCase()
  if (h === 'localhost' || h === '::1' || h === '[::1]') return true
  const m = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h)
  return m !== null && m.slice(1).every((p) => Number(p) <= 255)
}

/** O endereço aponta para este computador? Aceita texto ou URL já lida. */
export function isLoopbackUrl(url: string | URL): boolean {
  let u: URL
  try {
    u = typeof url === 'string' ? new URL(url) : url
  } catch {
    return false
  }
  return isLoopbackHost(u.hostname)
}

/** http(s) para este computador (servidor de desenvolvimento, por exemplo). */
export function isLocalHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url) && isLoopbackUrl(url)
}
