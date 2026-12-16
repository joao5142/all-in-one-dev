# Horas

Registro do que foi feito em cada projeto, mês a mês, com relatório em PDF e conexão com Claude.

## Por que é assim

- **Sem horas quando não faz sentido.** Nem todo contrato é por hora. A cobrança é do projeto (por hora, valor fixo, só registro) e decide as colunas da tabela e do PDF. Em valor fixo e só registro, horas são opcionais e nunca saem no PDF.
- **Fácil de preencher por fora.** Os dados são arquivos JSON pequenos, um por mês, dentro da biblioteca. Dá para editar à mão, e um Claude preenche pelo servidor MCP usando as mesmas regras da tela.
- **O PDF é o que se vê.** A pré-visualização e o PDF usam o mesmo componente.

## Arquivos

```
Dev Suite/
├── .devsuite/mcp.json            último uso do servidor MCP (só informativo)
└── Horas/
    ├── horas.json                projetos e dados do relatório (marca, nome, CNPJ, e-mail, cor)
    └── Loja Exemplo/
        ├── 2026-11.json          lançamentos de novembro
        └── 2026-12.json
```

Um lançamento:

```json
{
  "id": "l-mxnmrruss3bmor",
  "date": "2026-11-30",
  "endDate": null,
  "kind": "work",
  "title": "Demonstrativo de parceiro: cpf, hospital e classificação no excel",
  "details": "Mostrando cpf, hospital e classificação...\n\nSeparando os impostos...",
  "minutes": null,
  "detailsInPdf": true,
  "origin": "claude",
  "lastEditor": "claude",
  "createdAt": "2026-12-14T18:00:00.000Z",
  "updatedAt": "2026-12-14T18:00:00.000Z"
}
```

- `kind`: `work`, `vacation` (férias) ou `off` (folga).
- `endDate`: último dia de um período; precisa ser no mesmo mês de `date`.
- `minutes`: horas em minutos, ou `null`.
- `origin` / `lastEditor`: `user` ou `claude`.

Se um arquivo ficar com JSON inválido, o app avisa e não grava por cima. Itens ilegíveis dentro de um arquivo válido são ignorados na tela.

## Regras

| Regra                                   | Onde                                   |
| --------------------------------------- | -------------------------------------- |
| Validação de lançamento e projeto       | `applyEntryInput`, `applyProjectInput` |
| Resumo do mês (dias, férias, horas, R$) | `summarizeMonth`                       |
| O que cada cobrança mostra              | `tracksHours`, `reportShowsHours`      |

Tudo em `src/shared/hours.ts`, com testes em `hours.test.ts`. Dias trabalhados e de férias contam dias úteis (segunda a sexta) dentro dos períodos; um lançamento avulso em fim de semana conta como um dia.

## Servidor MCP

```
node out/mcp/horas-mcp.cjs --library "/caminho/da/sua/biblioteca"
```

| Ferramenta             | O que faz                                                        |
| ---------------------- | ---------------------------------------------------------------- |
| `listar_projetos`      | Projetos, cobrança, se guarda horas e meses com lançamentos.     |
| `listar_lancamentos`   | Lançamentos e resumo de um projeto em um mês (`AAAA-MM`).        |
| `adicionar_lancamento` | Novo lançamento (data, título, descrição, horas, tipo, período). |
| `editar_lancamento`    | Altera só os campos enviados de um lançamento existente.         |

Não existe ferramenta de excluir, de propósito. Horas enviadas para um projeto que não guarda horas são ignoradas. Erros voltam como texto que o modelo consegue corrigir (por exemplo, a lista de projetos existentes quando o nome não bate).

Para testar sem um Claude: `npx @modelcontextprotocol/inspector node out/mcp/horas-mcp.cjs --library "<pasta>"`. Os testes automáticos estão em `src/mcp/hours-mcp.test.ts`.

## Fora do escopo por enquanto

- Importar lançamentos antigos do Notion.
- Excluir pelo MCP e fila de "a revisar" (hoje o Claude grava direto e o item fica marcado).
- Vários serviços com valores diferentes no mesmo projeto.
