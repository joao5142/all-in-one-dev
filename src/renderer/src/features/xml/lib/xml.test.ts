// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  buildTissSummary,
  buildXmlSummary,
  detectProfile,
  runXPath,
  validateXml,
  xmlToJson,
  formatXml,
  isValidCpf,
  parseRuleSet,
  validateCustom,
  validateTiss,
  validateWellFormed,
} from './xml'

const TISS = `<?xml version="1.0" encoding="UTF-8"?>
<ans:mensagemTISS xmlns:ans="http://www.ans.gov.br/padroes/tiss/schemas">
  <ans:cabecalho>
    <ans:identificacaoTransacao>
      <ans:tipoTransacao>ENVIO_LOTE_GUIAS</ans:tipoTransacao>
      <ans:sequencialTransacao>1</ans:sequencialTransacao>
      <ans:dataRegistroTransacao>2026-12-01</ans:dataRegistroTransacao>
      <ans:horaRegistroTransacao>10:00:00</ans:horaRegistroTransacao>
    </ans:identificacaoTransacao>
    <ans:origem><ans:registroANS>123456</ans:registroANS></ans:origem>
    <ans:destino><ans:registroANS>12345</ans:registroANS></ans:destino>
    <ans:Padrao>4.01.00</ans:Padrao>
  </ans:cabecalho>
  <ans:prestadorParaOperadora>
    <ans:loteGuias>
      <ans:numeroLote>0412</ans:numeroLote>
      <ans:guiasTISS>
        <ans:guiaSP-SADT>
          <ans:numeroCarteira>00231457890</ans:numeroCarteira>
          <ans:cpfContratado>12345678900</ans:cpfContratado>
        </ans:guiaSP-SADT>
      </ans:guiasTISS>
    </ans:loteGuias>
  </ans:prestadorParaOperadora>
  <ans:epilogo><ans:hash>abc</ans:hash></ans:epilogo>
</ans:mensagemTISS>`

describe('xml', () => {
  it('acusa XML mal-formado', () => {
    expect(validateWellFormed('<a><b></a>').valid).toBe(false)
    expect(validateWellFormed('<a/>').valid).toBe(true)
  })

  it('valida regras TISS com namespace ans:', () => {
    const r = validateTiss(TISS)
    const messages = r.errors.map((e) => e.message).join('\n')
    expect(messages).toMatch(/registroANS inválido: "12345"/)
    expect(messages).toMatch(/CPF com dígito verificador inválido/)
    expect(r.warnings.some((w) => w.message.includes('ENVIO_LOTE_GUIAS'))).toBe(true)
  })

  it('confere dígitos do CPF', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true)
    expect(isValidCpf('111.111.111-11')).toBe(false)
  })

  it('aplica regras do convênio, inclusive com prefixo de namespace', () => {
    const rules = parseRuleSet(
      JSON.stringify({
        name: 'Teste',
        rules: [
          {
            type: 'pattern',
            xpath: '//numeroCarteira',
            regex: '^\\d{17}$',
            message: 'Carteira com 17 dígitos',
          },
          { type: 'required', xpath: '//senha', severity: 'warning' },
        ],
      }),
    )
    const r = validateCustom(TISS, rules)
    expect(r.errors[0].message).toBe('Carteira com 17 dígitos')
    expect(r.warnings).toHaveLength(1)
    expect(r.ruleName).toBe('Teste')
  })

  it('monta o resumo do lote', () => {
    const s = buildTissSummary(TISS)
    expect(s?.numeroLote).toBe('0412')
    expect(s?.totalGuias).toBe(1)
    expect(s?.versaoPadrao).toBe('4.01.00')
  })

  it('indenta XML', () => {
    expect(formatXml('<a><b>1</b><c/></a>')).toBe('<a>\n  <b>1</b>\n  <c/>\n</a>')
  })
})

const POM = `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <!-- build -->
  <modelVersion>4.0.0</modelVersion>
  <dependencies>
    <dependency scope="test"><artifactId>junit</artifactId><version>4.13</version></dependency>
    <dependency><artifactId>gson</artifactId><version>2.10</version></dependency>
  </dependencies>
</project>`

describe('qualquer XML', () => {
  it('resumo: raiz, declaração, namespaces, contagens e tags', () => {
    const s = buildXmlSummary(POM)!
    expect(s).toMatchObject({
      root: 'project',
      version: '1.0',
      encoding: 'UTF-8',
      elements: 9,
      attributes: 1,
      comments: 1,
      depth: 4,
    })
    expect(s.namespaces).toEqual([
      { prefix: '(padrão)', uri: 'http://maven.apache.org/POM/4.0.0' },
      { prefix: 'xsi', uri: 'http://www.w3.org/2001/XMLSchema-instance' },
    ])
    expect(s.tags.slice(0, 3)).toEqual([
      { name: 'artifactId', count: 2 },
      { name: 'dependency', count: 2 },
      { name: 'version', count: 2 },
    ])
    expect(detectProfile(POM)).toBeNull()
  })

  it('XPath: elementos, atributos, contas e nome local em namespace padrão', () => {
    expect(runXPath(POM, '//artifactId').matches.map((m) => m.value)).toEqual(['junit', 'gson'])
    // local-name() é testado no app (o XPath do jsdom falha com ele).
    expect(runXPath(POM, '//@scope').matches).toEqual([
      { path: '/project/dependencies/dependency/@scope', kind: 'atributo', value: 'test' },
    ])
    expect(runXPath(POM, 'count(//@scope)').matches[0].value).toBe('1')
    expect(runXPath(POM, '//[').error).toMatch(/inválida/)
  })

  it('JSON e validação sem regras TISS', () => {
    const json = JSON.parse(xmlToJson(POM))
    expect(json.project.dependencies.dependency[0]).toEqual({
      '@scope': 'test',
      artifactId: 'junit',
      version: '4.13',
    })
    expect(validateXml(POM, null)).toEqual({ valid: true, errors: [], warnings: [], ruleName: undefined })
    expect(validateXml('<a><b></a>', null).valid).toBe(false)
    const rules = {
      name: 'pom',
      rules: [{ xpath: '//packaging', type: 'required' as const, message: 'Falta packaging' }],
    }
    expect(validateXml(POM, rules).errors.map((e) => e.message)).toEqual(['Falta packaging'])
  })

  it('perfil TISS detectado pela raiz', () => {
    const tiss =
      '<ans:mensagemTISS xmlns:ans="http://www.ans.gov.br/padroes/tiss/schemas"><ans:cabecalho><ans:Padrao>4.01.00</ans:Padrao></ans:cabecalho></ans:mensagemTISS>'
    expect(detectProfile(tiss)).toEqual({ id: 'tiss', label: 'TISS 4.01.00' })
    expect(validateXml(tiss, null).errors.length + validateXml(tiss, null).warnings.length).toBeGreaterThan(0)
  })
})
