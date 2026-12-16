# Testes de ponta a ponta

Abrem o app de verdade (Electron, pelo Playwright), clicam e conferem o que aparece. Complementam os testes de unidade (`npm run check`), que não abrem janela.

```bash
npm run e2e                 # build + todos os testes
npm run e2e:only -- sql     # só os indicados, usando o build que já está em out/
xvfb-run -a npm run e2e     # Linux sem tela
```

Cada teste roda numa pasta temporária: `AIO_TEST_HOME` faz o app guardar dados, biblioteca e documentos lá dentro e ignorar o `.env` do projeto. Nada encosta nos seus dados reais nem usa a sua chave do OpenRouter. Essa variável só vale fora do instalador (`app.isPackaged` falso).

Um teste falha quando sai com erro ou imprime uma linha `FALHOU`. Imprimir `PULADO` (ex.: banco não configurado) conta como pulado. As capturas de tela ficam em `e2e/out/<teste>/` (fora do git).

## Testes

| Arquivo                                             | O que cobre                                                                   |
| --------------------------------------------------- | ----------------------------------------------------------------------------- |
| `smoke`                                             | abre o app, passa por todas as ferramentas, atalhos e paleta                  |
| `docs`, `propostas`, `projetos`, `tarefas-markdown` | fluxos de cada ferramenta                                                     |
| `assistente`, `assistente-alcance`                  | assistente com modelo falso: ferramentas, confirmação, o que ele alcança      |
| `modelos-env`                                       | modelos do assistente e do agente SQL vindos do `.env`                        |
| `marca-e-xml`                                       | logo personalizado e ferramenta XML                                           |
| `paineis`, `zoom`                                   | painéis redimensionáveis e tamanho do texto                                   |
| `seguranca`                                         | CSP, links externos, abrir janelas, protocolos inseguros                      |
| `sql`                                               | cliente SQL e agente contra MySQL e PostgreSQL reais                          |
| `sqlite`                                            | SQLite: arquivo, cadeado, prévia, o que nunca roda, agente e consulta sem fim |

## Bancos para o teste do SQL

O `sql` precisa de um MySQL (ou MariaDB) e de um PostgreSQL com SSL. Sem eles, ele é pulado.

```bash
# dados de exemplo
mysql -u app -p assinatura_digital < e2e/fixtures/mysql.sql
psql -U postgres -d micro -f e2e/fixtures/postgres.sql

AIO_E2E_MYSQL=mysql://app:senha@127.0.0.1:3306/assinatura_digital \
AIO_E2E_PG=postgres://postgres:senha@127.0.0.1:5432/micro \
npm run e2e:only -- sql
```

Os testes de unidade do SQL usam `AIO_TEST_MYSQL`, `AIO_TEST_PG` e `AIO_TEST_CA` (certificado da autoridade que assinou o do banco) do mesmo jeito.

## Escrevendo um teste novo

Crie `e2e/<nome>.e2e.cjs`. O básico:

```js
const { launch, out } = require('./lib.cjs')

;(async () => {
  const app = await launch()
  const page = await app.firstWindow()
  const ok = (nome, passou) => console.log((passou ? 'OK  ' : 'FALHOU ') + nome)
  await page.getByRole('button', { name: 'Usar esta pasta' }).click() // primeira abertura
  await page
    .locator('nav[aria-label="Navegação"] button', { hasText: /^Notas/ })
    .first()
    .click()
  ok('abre as notas', await page.locator('[data-tool="notes"]:visible').first().isVisible())
  await page.screenshot({ path: out('<nome>') + '/1.png' })
  await app.close()
})()
```
