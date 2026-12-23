import createDOMPurify from 'dompurify'

export interface CleanEmail {
  html: string
  /** Imagens de fora que ficaram de fora: elas avisam o remetente de que você abriu. */
  blocked: number
}

/** Instância própria: as regras do Markdown do app (que tiram `style`) não valem aqui. */
const purify = createDOMPurify(window)

const LOCAL_IMAGE = /^data:image\/(png|jpe?g|gif|webp|bmp);base64,/i

/** CSS sem nada que busque algo fora nem saia do lugar. */
const cleanCss = (css: string): string =>
  css
    .replace(/@import[^;]*;?/gi, '')
    .replace(/url\s*\([^)]*\)/gi, 'none')
    .replace(/image-set\s*\([^)]*\)/gi, 'none')
    .replace(/expression\s*\(/gi, '(')

/**
 * Limpa o HTML de um e-mail. Sai sem script, formulário, quadro ou nada que carregue da internet.
 * Os links perdem o `href` e viram `data-href`: quem abre é o app, depois de mostrar o endereço.
 */
export function cleanEmailHtml(raw: string): CleanEmail {
  let blocked = 0
  const body = purify.sanitize(raw, {
    WHOLE_DOCUMENT: false,
    RETURN_DOM_FRAGMENT: true,
    FORCE_BODY: true,
    ADD_TAGS: ['style', 'center', 'font'],
    ADD_ATTR: ['bgcolor', 'align', 'valign', 'width', 'height', 'cellpadding', 'cellspacing', 'border'],
    FORBID_TAGS: [
      'form', 'input', 'button', 'textarea', 'select', 'option', 'iframe', 'object', 'embed', 'link', 'meta',
      'base', 'svg', 'math', 'video', 'audio', 'source', 'track', 'picture', 'dialog', 'template', 'slot',
    ], // prettier-ignore
    FORBID_ATTR: ['srcset', 'background', 'ping', 'target', 'id', 'name', 'action', 'formaction', 'poster'],
    ALLOW_DATA_ATTR: false,
  }) as DocumentFragment
  for (const el of body.querySelectorAll('style')) el.textContent = cleanCss(el.textContent ?? '')
  for (const el of body.querySelectorAll<HTMLElement>('[style]'))
    el.setAttribute('style', cleanCss(el.getAttribute('style') ?? ''))
  for (const img of body.querySelectorAll('img')) {
    if (LOCAL_IMAGE.test(img.getAttribute('src') ?? '')) continue
    blocked++
    const alt = (img.getAttribute('alt') ?? '').trim()
    if (alt) {
      const text = document.createElement('span')
      text.textContent = alt
      img.replaceWith(text)
    } else img.remove()
  }
  for (const a of body.querySelectorAll('a, area')) {
    const href = a.getAttribute('href') ?? ''
    a.removeAttribute('href')
    if (/^(https?:|mailto:)/i.test(href)) {
      a.setAttribute('data-href', href)
      a.setAttribute('role', 'link')
      a.setAttribute('tabindex', '0')
      a.setAttribute('title', href)
    }
  }
  const box = document.createElement('div')
  box.append(body)
  return { html: box.innerHTML, blocked }
}

/** Página isolada do e-mail: política própria, sem script e sem rede. */
export function emailDocument(html: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><style>html{background:#fff;color:#1d1f24;font:15px/1.65 'Segoe UI',system-ui,sans-serif;overflow-wrap:anywhere}body{margin:0;padding:4px 40px 32px}img{max-width:100%;height:auto}[data-href]{color:#2f4fd0;text-decoration:underline;cursor:pointer}table{max-width:100%}pre{white-space:pre-wrap}</style></head><body>${html}</body></html>`
}

/** O texto do link mostra um site, mas ele leva a outro? É o golpe mais comum. */
export function misleadingLink(text: string, href: string): boolean {
  const shown = /(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:[/:?#\s]|$)/i.exec(text.trim())?.[1]
  if (!shown || /@/.test(text)) return false
  try {
    const real = new URL(href).hostname.toLowerCase().replace(/^www\./, '')
    const claimed = shown.toLowerCase().replace(/^www\./, '')
    return real !== claimed && !real.endsWith(`.${claimed}`)
  } catch {
    return false
  }
}
