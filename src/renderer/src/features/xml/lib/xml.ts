/**
 * Leitura de qualquer XML: árvore, resumo, XPath, conversão para JSON e
 * validação (estrutura, regras próprias em JSON e, quando o arquivo é TISS,
 * as regras do padrão TISS). Usa o DOMParser do navegador; sem dependências.
 */

export interface XmlIssue {
  level: 'error' | 'warning'
  message: string
  location?: string
}

export interface ValidationResult {
  valid: boolean
  errors: XmlIssue[]
  warnings: XmlIssue[]
  /** Nome do conjunto de regras usado (regras do convênio). */
  ruleName?: string
}

export interface XmlNode {
  type: 'element' | 'text' | 'comment'
  name?: string
  value?: string
  attrs?: Record<string, string>
  children?: XmlNode[]
}

export function parseXml(source: string): { doc: Document | null; error: string | null } {
  const doc = new DOMParser().parseFromString(source, 'text/xml')
  const err = doc.getElementsByTagName('parsererror')[0]
  if (err) return { doc: null, error: (err.textContent ?? 'Erro de leitura').trim() }
  return { doc, error: null }
}

export function toTree(node: Node): XmlNode | null {
  if (node.nodeType === Node.TEXT_NODE || node.nodeType === Node.CDATA_SECTION_NODE) {
    const value = (node.nodeValue ?? '').trim()
    return value ? { type: 'text', value } : null
  }
  if (node.nodeType === Node.COMMENT_NODE) return { type: 'comment', value: node.nodeValue ?? '' }
  if (node.nodeType !== Node.ELEMENT_NODE) return null
  const el = node as Element
  const attrs: Record<string, string> = {}
  for (const a of Array.from(el.attributes)) attrs[a.name] = a.value
  const children = Array.from(el.childNodes)
    .map(toTree)
    .filter((c): c is XmlNode => c !== null)
  return { type: 'element', name: el.nodeName, attrs, children }
}

/** Indenta o XML (2 espaços) preservando textos curtos na mesma linha. */
export function formatXml(xml: string): string {
  const pad = '  '
  let depth = 0
  return xml
    .replace(/>\s*</g, '>\n<')
    .split('\n')
    .map((line) => {
      const trimmed = line.trim()
      if (/^<\/[^>]+>$/.test(trimmed)) depth = Math.max(0, depth - 1)
      const out = pad.repeat(depth) + trimmed
      const opens = /^<[^!?/][^>]*[^/]>$/.test(trimmed) || /^<[^!?/>]>$/.test(trimmed)
      const closesInline = /^<[^>]+>.*<\/[^>]+>$/.test(trimmed)
      if (opens && !closesInline) depth++
      return out
    })
    .join('\n')
}

// ---------- Regras TISS ----------

export const TISS_RULES = {
  rootElements: ['mensagemTISS', 'MensagemTISS'],
  transactionTypes: [
    'envioLoteGuias',
    'cancelaGuia',
    'solicitacaoStatusProtocolo',
    'solicitacaoStatusAutorizacao',
    'solicitacaoCredenciamento',
    'loteGuias',
    'reciboPagamento',
    'demonstrativoRetorno',
    'demonstrativoAnaliseConta',
    'demonstrativoPagamento',
    'protocoloRecurso',
    'recursoGlosa',
  ],
  requiredBlocks: {
    cabecalho: ['identificacaoTransacao', 'origem', 'destino', 'Padrao'],
    identificacaoTransacao: [
      'tipoTransacao',
      'sequencialTransacao',
      'dataRegistroTransacao',
      'horaRegistroTransacao',
    ],
  },
  patterns: {
    registroANS: /^\d{6}$/,
    cpf: /^\d{11}$/,
    cnpj: /^\d{14}$/,
    data: /^\d{4}-\d{2}-\d{2}$/,
  },
  dateFields: [
    'dataRegistroTransacao',
    'dataEmissaoGuia',
    'dataValidadeSenha',
    'dataAutorizacao',
    'dataSolicitacao',
    'dataInicioFaturamento',
    'dataFimFaturamento',
    'dataInicialFaturamento',
    'dataFinalFaturamento',
    'dataExecucao',
    'dataInicioInternacao',
    'dataFimInternacao',
    'dataEmissao',
    'dataRealizacao',
    'dataAtendimento',
  ],
  guideTypes: [
    'guiaSP-SADT',
    'guiaConsulta',
    'guiaResumoInternacao',
    'guiaHonorarioIndividual',
    'guiaOdontologica',
  ],
}

const localName = (el: Element): string => el.nodeName.split(':').pop() ?? el.nodeName
const textOf = (el: Element | null): string => (el?.textContent ?? '').trim()

export function findFirst(root: Element, name: string): Element | null {
  const queue: Element[] = [root]
  while (queue.length) {
    const node = queue.shift()!
    for (const child of Array.from(node.children)) {
      if (localName(child) === name) return child
      queue.push(child)
    }
  }
  return null
}

export function findAll(root: Element, name: string): Element[] {
  const out: Element[] = []
  const queue: Element[] = [root]
  while (queue.length) {
    const node = queue.shift()!
    for (const child of Array.from(node.children)) {
      if (localName(child) === name) out.push(child)
      queue.push(child)
    }
  }
  return out
}

export function pathOf(el: Element): string {
  const parts: string[] = []
  let cur: Element | null = el
  while (cur) {
    parts.unshift(cur.nodeName)
    cur = cur.parentElement
  }
  return '/' + parts.join('/')
}

export function isValidCpf(raw: string): boolean {
  const cpf = raw.replace(/\D/g, '')
  if (cpf.length !== 11 || /^(\d)\1+$/.test(cpf)) return false
  const digit = (len: number) => {
    let sum = 0
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i)
    const d = (sum * 10) % 11
    return d === 10 ? 0 : d
  }
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10])
}

export function validateWellFormed(source: string): ValidationResult {
  const { error } = parseXml(source)
  return error
    ? { valid: false, errors: [{ level: 'error', message: `XML mal-formado: ${error}` }], warnings: [] }
    : { valid: true, errors: [], warnings: [] }
}

export function validateTiss(source: string): ValidationResult {
  const { doc, error } = parseXml(source)
  if (!doc) return { valid: false, errors: [{ level: 'error', message: error ?? 'Erro' }], warnings: [] }
  const errors: XmlIssue[] = []
  const warnings: XmlIssue[] = []
  const root = doc.documentElement
  const rootName = root.nodeName

  if (!TISS_RULES.rootElements.includes(localName(root))) {
    warnings.push({
      level: 'warning',
      message: `Elemento raiz "${rootName}" não é padrão TISS (esperado mensagemTISS).`,
      location: `/${rootName}`,
    })
  }
  const ns =
    Array.from(root.attributes).find((a) => a.name === 'xmlns' || a.name.startsWith('xmlns:'))?.value ?? ''
  if (!/tiss|ans/i.test(ns)) {
    warnings.push({
      level: 'warning',
      message: 'Namespace TISS/ANS não encontrado no elemento raiz.',
      location: `/${rootName}`,
    })
  }

  const cabecalho = findFirst(root, 'cabecalho')
  if (!cabecalho) {
    errors.push({ level: 'error', message: 'Bloco <cabecalho> não encontrado.', location: `/${rootName}` })
  } else {
    requireChildren(cabecalho, TISS_RULES.requiredBlocks.cabecalho, '/cabecalho', errors)
    const ident = findFirst(cabecalho, 'identificacaoTransacao')
    if (ident) {
      requireChildren(
        ident,
        TISS_RULES.requiredBlocks.identificacaoTransacao,
        '/cabecalho/identificacaoTransacao',
        errors,
      )
      const tipo = textOf(findFirst(ident, 'tipoTransacao'))
      if (tipo && !TISS_RULES.transactionTypes.includes(tipo)) {
        warnings.push({
          level: 'warning',
          message: `Tipo de transação "${tipo}" não é conhecido no padrão TISS.`,
          location: '/cabecalho/identificacaoTransacao/tipoTransacao',
        })
      }
    }
  }

  for (const el of findAll(root, 'registroANS')) {
    const v = textOf(el)
    if (!TISS_RULES.patterns.registroANS.test(v))
      errors.push({
        level: 'error',
        message: `registroANS inválido: "${v}" (esperado 6 dígitos).`,
        location: pathOf(el),
      })
  }
  for (const el of [...findAll(root, 'CPF'), ...findAll(root, 'cpf'), ...findAll(root, 'cpfContratado')]) {
    const v = textOf(el).replace(/[.-]/g, '')
    if (!TISS_RULES.patterns.cpf.test(v))
      errors.push({
        level: 'error',
        message: `CPF inválido: "${textOf(el)}" (esperado 11 dígitos).`,
        location: pathOf(el),
      })
    else if (!isValidCpf(v))
      errors.push({
        level: 'error',
        message: `CPF com dígito verificador inválido: "${textOf(el)}".`,
        location: pathOf(el),
      })
  }
  for (const el of [...findAll(root, 'CNPJ'), ...findAll(root, 'cnpjContratado')]) {
    const v = textOf(el).replace(/[./-]/g, '')
    if (!TISS_RULES.patterns.cnpj.test(v))
      errors.push({
        level: 'error',
        message: `CNPJ inválido: "${textOf(el)}" (esperado 14 dígitos).`,
        location: pathOf(el),
      })
  }
  for (const field of TISS_RULES.dateFields) {
    for (const el of findAll(root, field)) {
      const v = textOf(el)
      if (v && !TISS_RULES.patterns.data.test(v))
        errors.push({
          level: 'error',
          message: `${field} inválida: "${v}" (formato AAAA-MM-DD).`,
          location: pathOf(el),
        })
    }
  }
  for (const el of findAll(root, 'codigoProcedimento')) {
    const v = textOf(el)
    if (v && !/^\d+$/.test(v))
      warnings.push({
        level: 'warning',
        message: `Código de procedimento possivelmente inválido: "${v}".`,
        location: pathOf(el),
      })
  }
  if (!findFirst(root, 'hash') && !findFirst(root, 'epilogo')) {
    warnings.push({
      level: 'warning',
      message: 'Elemento <hash>/<epilogo> não encontrado (exigido pelo padrão TISS).',
      location: `/${rootName}`,
    })
  }
  const total = findFirst(root, 'valorTotalGeral') ?? findFirst(root, 'valorTotal')
  if (total) {
    const v = parseFloat(textOf(total).replace(',', '.'))
    if (Number.isNaN(v) || v < 0)
      errors.push({
        level: 'error',
        message: `valorTotal inválido: "${textOf(total)}".`,
        location: pathOf(total),
      })
  }
  return { valid: errors.length === 0, errors, warnings }
}

function requireChildren(parent: Element, names: string[], base: string, errors: XmlIssue[]): void {
  for (const name of names) {
    if (!findFirst(parent, name))
      errors.push({
        level: 'error',
        message: `Elemento obrigatório <${name}> ausente em ${base}.`,
        location: `${base}/${name}`,
      })
  }
}

// ---------- Regras do convênio (JSON) ----------

/**
 * Formato das regras (arquivo .json em XML/Regras na biblioteca):
 * { "name": "Operadora Exemplo 2024", "rules": [
 *   { "type": "required", "xpath": "//numeroCarteira", "message": "Carteira obrigatória" },
 *   { "type": "pattern", "xpath": "//numeroCarteira", "regex": "^\\d{17}$" },
 *   { "type": "enum", "xpath": "//caraterAtendimento", "values": ["1","2"] },
 *   { "type": "maxlength" | "minvalue" | "maxvalue", "xpath": "...", "value": 20 },
 *   { "type": "forbidden", "xpath": "..." }
 * ] }
 */
export interface CustomRule {
  type: 'required' | 'pattern' | 'enum' | 'maxlength' | 'minvalue' | 'maxvalue' | 'forbidden'
  xpath: string
  message?: string
  severity?: 'error' | 'warning'
  regex?: string
  values?: string[]
  value?: number
}

export interface RuleSet {
  name?: string
  rules: CustomRule[]
}

export function parseRuleSet(json: string): RuleSet {
  const data = JSON.parse(json) as Partial<RuleSet>
  if (!data || !Array.isArray(data.rules))
    throw new Error('O arquivo de regras precisa ter uma lista "rules".')
  return { name: data.name, rules: data.rules }
}

function evalXPath(doc: Document, expr: string): Element[] {
  try {
    const result = doc.evaluate(expr, doc, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null)
    const out: Element[] = []
    for (let i = 0; i < result.snapshotLength; i++) {
      const n = result.snapshotItem(i)
      if (n && n.nodeType === Node.ELEMENT_NODE) out.push(n as Element)
    }
    // Documentos com namespace (ans:) não casam com //nome; cai para busca pelo nome local.
    if (out.length === 0) {
      const m = /^\/\/([A-Za-z_][\w-]*)$/.exec(expr)
      if (m) return findAll(doc.documentElement, m[1])
    }
    return out
  } catch {
    const m = /^\/\/([A-Za-z_][\w-]*)$/.exec(expr)
    return m ? findAll(doc.documentElement, m[1]) : []
  }
}

export function validateCustom(source: string, ruleSet: RuleSet): ValidationResult {
  const { doc, error } = parseXml(source)
  if (!doc) return { valid: false, errors: [{ level: 'error', message: error ?? 'Erro' }], warnings: [] }
  const errors: XmlIssue[] = []
  const warnings: XmlIssue[] = []
  const report = (rule: CustomRule, fallback: string, location: string) => {
    const issue: XmlIssue = { level: rule.severity ?? 'error', message: rule.message ?? fallback, location }
    ;(issue.level === 'warning' ? warnings : errors).push(issue)
  }
  for (const rule of ruleSet.rules) {
    try {
      const nodes = evalXPath(doc, rule.xpath)
      const values = nodes.map((n) => ({ node: n, text: textOf(n) }))
      switch (rule.type) {
        case 'required':
          if (!nodes.length) report(rule, `Elemento obrigatório não encontrado: ${rule.xpath}`, rule.xpath)
          break
        case 'forbidden':
          if (nodes.length) report(rule, `Elemento proibido presente: ${rule.xpath}`, rule.xpath)
          break
        case 'pattern': {
          const re = new RegExp(rule.regex ?? '.*')
          for (const v of values)
            if (v.text && !re.test(v.text))
              report(rule, `Valor "${v.text}" fora do padrão ${rule.regex}`, pathOf(v.node))
          break
        }
        case 'enum':
          for (const v of values)
            if (v.text && !(rule.values ?? []).includes(v.text))
              report(
                rule,
                `Valor "${v.text}" não permitido (${(rule.values ?? []).join(', ')})`,
                pathOf(v.node),
              )
          break
        case 'maxlength':
          for (const v of values)
            if (v.text.length > (rule.value ?? Infinity))
              report(rule, `Valor excede ${rule.value} caracteres`, pathOf(v.node))
          break
        case 'minvalue':
        case 'maxvalue':
          for (const v of values) {
            const n = parseFloat(v.text.replace(',', '.'))
            if (Number.isNaN(n)) continue
            if (rule.type === 'minvalue' && n < (rule.value ?? -Infinity))
              report(rule, `Valor menor que ${rule.value}`, pathOf(v.node))
            if (rule.type === 'maxvalue' && n > (rule.value ?? Infinity))
              report(rule, `Valor maior que ${rule.value}`, pathOf(v.node))
          }
          break
      }
    } catch (err) {
      warnings.push({
        level: 'warning',
        message: `Erro ao aplicar regra ${rule.xpath}: ${(err as Error).message}`,
      })
    }
  }
  return { valid: errors.length === 0, errors, warnings, ruleName: ruleSet.name }
}

// ---------- Resumo ----------

export interface TissSummary {
  tipoTransacao: string
  sequencialTransacao: string
  dataRegistro: string
  horaRegistro: string
  versaoPadrao: string
  origemRegistroANS: string
  origemDocumento: string
  origemNome: string
  destinoRegistroANS: string
  numeroLote: string
  totalLotes: number
  totalGuias: number
  tiposGuia: string[]
  valorTotal: string
  hash: string
}

export function buildTissSummary(source: string): TissSummary | null {
  const { doc } = parseXml(source)
  if (!doc) return null
  const root = doc.documentElement
  const origem = findFirst(root, 'origem')
  const destino = findFirst(root, 'destino')
  const guides = TISS_RULES.guideTypes
    .map((t) => [t, findAll(root, t).length] as const)
    .filter(([, n]) => n > 0)
  return {
    tipoTransacao: textOf(findFirst(root, 'tipoTransacao')),
    sequencialTransacao: textOf(findFirst(root, 'sequencialTransacao')),
    dataRegistro: textOf(findFirst(root, 'dataRegistroTransacao')),
    horaRegistro: textOf(findFirst(root, 'horaRegistroTransacao')),
    versaoPadrao: textOf(findFirst(root, 'Padrao')) || textOf(findFirst(root, 'versaoPadrao')),
    origemRegistroANS: origem ? textOf(findFirst(origem, 'registroANS')) : '',
    origemDocumento: origem
      ? textOf(findFirst(origem, 'CNPJ')) ||
        textOf(findFirst(origem, 'CPF')) ||
        textOf(findFirst(origem, 'codigoPrestadorNaOperadora'))
      : '',
    origemNome: origem
      ? textOf(findFirst(origem, 'nomeContratado')) || textOf(findFirst(origem, 'nome'))
      : '',
    destinoRegistroANS: destino ? textOf(findFirst(destino, 'registroANS')) : '',
    numeroLote: textOf(findFirst(root, 'numeroLote')),
    totalLotes: findAll(root, 'loteGuias').length,
    totalGuias: guides.reduce((sum, [, n]) => sum + n, 0),
    tiposGuia: guides.map(([t, n]) => `${t} (${n})`),
    valorTotal: textOf(findFirst(root, 'valorTotalGeral') ?? findFirst(root, 'valorTotal')),
    hash: textOf(findFirst(root, 'hash')),
  }
}

/** Relatório de texto com o resultado das validações de vários arquivos. */
export function buildReport(files: Array<{ name: string; result: ValidationResult | null }>): string {
  const lines = [`Relatório de validação XML — ${new Date().toLocaleString('pt-BR')}`, '']
  for (const f of files) {
    lines.push(`== ${f.name} ==`)
    if (!f.result) {
      lines.push('Não validado.', '')
      continue
    }
    lines.push(f.result.valid ? 'Situação: válido' : 'Situação: com erros')
    if (f.result.ruleName) lines.push(`Regras: ${f.result.ruleName}`)
    for (const i of [...f.result.errors, ...f.result.warnings]) {
      lines.push(
        `[${i.level === 'error' ? 'ERRO' : 'AVISO'}] ${i.message}${i.location ? ` (${i.location})` : ''}`,
      )
    }
    lines.push('')
  }
  return lines.join('\n')
}

// ---------- Genérico (qualquer XML) ----------

export interface XmlProfile {
  id: 'tiss'
  label: string
}

/** Perfis conhecidos. Hoje só o TISS (ANS): raiz mensagemTISS ou namespace da ANS. */
export function detectProfile(source: string): XmlProfile | null {
  const { doc } = parseXml(source)
  if (!doc) return null
  const root = doc.documentElement
  const ns = root.namespaceURI ?? ''
  if (!TISS_RULES.rootElements.includes(localName(root)) && !/ans\.gov\.br/i.test(ns)) return null
  const version = textOf(findFirst(root, 'Padrao')) || textOf(findFirst(root, 'versaoPadrao'))
  return { id: 'tiss', label: version ? `TISS ${version}` : 'TISS' }
}

export interface XmlSummary {
  root: string
  version: string
  encoding: string
  bytes: number
  elements: number
  attributes: number
  textNodes: number
  comments: number
  cdata: number
  depth: number
  namespaces: Array<{ prefix: string; uri: string }>
  /** Tags mais frequentes (nome com prefixo). */
  tags: Array<{ name: string; count: number }>
}

export function buildXmlSummary(source: string): XmlSummary | null {
  const { doc } = parseXml(source)
  if (!doc) return null
  const decl = /^\uFEFF?\s*<\?xml([^?]*)\?>/.exec(source)
  const attr = (name: string) =>
    decl ? (new RegExp(`${name}\\s*=\\s*["']([^"']+)`).exec(decl[1])?.[1] ?? '') : ''
  const out: XmlSummary = {
    root: doc.documentElement.nodeName,
    version: attr('version'),
    encoding: attr('encoding'),
    bytes: new TextEncoder().encode(source).length,
    elements: 0,
    attributes: 0,
    textNodes: 0,
    comments: 0,
    cdata: 0,
    depth: 0,
    namespaces: [],
    tags: [],
  }
  const tags = new Map<string, number>()
  const ns = new Map<string, string>()
  const walk = (node: Node, depth: number) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as Element
        out.elements++
        out.depth = Math.max(out.depth, depth)
        tags.set(el.nodeName, (tags.get(el.nodeName) ?? 0) + 1)
        for (const a of Array.from(el.attributes)) {
          if (a.name === 'xmlns' || a.name.startsWith('xmlns:')) {
            const prefix = a.name === 'xmlns' ? '(padrão)' : a.name.slice(6)
            if (!ns.has(prefix)) ns.set(prefix, a.value)
          } else out.attributes++
        }
        walk(el, depth + 1)
      } else if (child.nodeType === Node.TEXT_NODE) {
        if ((child.nodeValue ?? '').trim()) out.textNodes++
      } else if (child.nodeType === Node.CDATA_SECTION_NODE) out.cdata++
      else if (child.nodeType === Node.COMMENT_NODE) out.comments++
    }
  }
  walk(doc, 1)
  out.namespaces = [...ns].map(([prefix, uri]) => ({ prefix, uri }))
  out.tags = [...tags]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 30)
  return out
}

export interface XPathMatch {
  path: string
  kind: 'elemento' | 'atributo' | 'texto' | 'valor'
  value: string
}

const MAX_MATCHES = 500

/**
 * Roda uma expressão XPath. Os prefixos declarados no arquivo (xmlns:ans…)
 * valem na expressão; "//nome" sem resultado num arquivo com namespace padrão
 * procura pelo nome local. Contas (count(), sum()) voltam como um valor.
 */
export function runXPath(
  source: string,
  expr: string,
): { matches: XPathMatch[]; total: number; error: string | null } {
  const { doc, error } = parseXml(source)
  if (!doc) return { matches: [], total: 0, error: error ?? 'XML inválido' }
  const query = expr.trim()
  if (!query) return { matches: [], total: 0, error: null }
  const prefixes = new Map<string, string>()
  for (const el of Array.from(doc.getElementsByTagName('*')))
    for (const a of Array.from(el.attributes))
      if (a.name.startsWith('xmlns:') && !prefixes.has(a.name.slice(6)))
        prefixes.set(a.name.slice(6), a.value)
  const resolver = (prefix: string | null) => (prefix ? (prefixes.get(prefix) ?? null) : null)
  const fromNode = (n: Node): XPathMatch => {
    if (n.nodeType === Node.ATTRIBUTE_NODE) {
      const a = n as Attr
      return {
        path: `${a.ownerElement ? pathOf(a.ownerElement) : ''}/@${a.name}`,
        kind: 'atributo',
        value: a.value,
      }
    }
    if (n.nodeType === Node.ELEMENT_NODE) {
      const el = n as Element
      const leaf = el.children.length === 0
      return { path: pathOf(el), kind: 'elemento', value: leaf ? textOf(el) : `${el.children.length} filhos` }
    }
    return {
      path: n.parentElement ? pathOf(n.parentElement) : '',
      kind: 'texto',
      value: (n.nodeValue ?? '').trim(),
    }
  }
  try {
    const r = doc.evaluate(query, doc, resolver, XPathResult.ANY_TYPE, null)
    if (r.resultType === XPathResult.NUMBER_TYPE)
      return {
        matches: [{ path: query, kind: 'valor', value: String(r.numberValue) }],
        total: 1,
        error: null,
      }
    if (r.resultType === XPathResult.STRING_TYPE)
      return { matches: [{ path: query, kind: 'valor', value: r.stringValue }], total: 1, error: null }
    if (r.resultType === XPathResult.BOOLEAN_TYPE)
      return {
        matches: [{ path: query, kind: 'valor', value: r.booleanValue ? 'verdadeiro' : 'falso' }],
        total: 1,
        error: null,
      }
    const nodes: Node[] = []
    for (let n = r.iterateNext(); n; n = r.iterateNext()) nodes.push(n)
    if (nodes.length === 0) {
      const m = /^\/\/([A-Za-z_][\w.-]*)$/.exec(query)
      if (m) nodes.push(...findAll(doc.documentElement, m[1]))
      if (m && localName(doc.documentElement) === m[1]) nodes.unshift(doc.documentElement)
    }
    return { matches: nodes.slice(0, MAX_MATCHES).map(fromNode), total: nodes.length, error: null }
  } catch (err) {
    return { matches: [], total: 0, error: `Expressão inválida: ${(err as Error).message}` }
  }
}

type JsonValue = string | number | boolean | null | JsonValue[] | { [k: string]: JsonValue }

/** XML → JSON: atributos como "@nome", texto misto como "#text", elementos repetidos viram lista. */
export function xmlToJson(source: string): string {
  const { doc, error } = parseXml(source)
  if (!doc) throw new Error(error ?? 'XML inválido')
  const convert = (el: Element): JsonValue => {
    const obj: { [k: string]: JsonValue } = {}
    for (const a of Array.from(el.attributes)) obj[`@${a.name}`] = a.value
    const text = Array.from(el.childNodes)
      .filter((n) => n.nodeType === Node.TEXT_NODE || n.nodeType === Node.CDATA_SECTION_NODE)
      .map((n) => n.nodeValue ?? '')
      .join('')
      .trim()
    for (const child of Array.from(el.children)) {
      const value = convert(child)
      const prev = obj[child.nodeName]
      obj[child.nodeName] =
        prev === undefined ? value : Array.isArray(prev) ? [...prev, value] : [prev, value]
    }
    if (Object.keys(obj).length === 0) return text
    if (text) obj['#text'] = text
    return obj
  }
  const root = doc.documentElement
  return JSON.stringify({ [root.nodeName]: convert(root) }, null, 2)
}

/** Validação completa: estrutura; regras TISS se o arquivo for TISS; regras próprias se houver. */
export function validateXml(source: string, ruleSet: RuleSet | null): ValidationResult {
  const wf = validateWellFormed(source)
  if (!wf.valid) return wf
  const parts: ValidationResult[] = []
  if (detectProfile(source)?.id === 'tiss') parts.push(validateTiss(source))
  if (ruleSet) parts.push(validateCustom(source, ruleSet))
  const errors = parts.flatMap((p) => p.errors)
  const warnings = parts.flatMap((p) => p.warnings)
  return { valid: errors.length === 0, errors, warnings, ruleName: ruleSet?.name }
}
