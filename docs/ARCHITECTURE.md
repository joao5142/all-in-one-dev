# Arquitetura

## Objetivo

Um único app com as ferramentas (Código, XML, Diagramas, Notas, Foco e Horas), cada uma na sua tela, com navegação rápida entre elas e um lugar único para salvar arquivos organizados em pastas e subpastas.

## Decisões

| Decisão             | Escolha                                                                  | Por quê                                                                                          |
| ------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Base                | Electron + React 18 + TypeScript estrito, empacotado com electron-vite   | O SqlDraw já era React/TS; os outros eram JS puro sem componentes. Um padrão só facilita manter. |
| Estado              | Zustand, um store por ferramenta                                         | Já usado no SqlDraw; simples, sem boilerplate.                                                   |
| Estilo              | Tailwind 4 com tokens próprios (`@theme inline` em `styles/globals.css`) | Cores e cor de destaque por ferramenta num lugar só (`--tool`).                                  |
| Arquivos do usuário | Pastas reais em disco (a "biblioteca")                                   | Subpastas de verdade, visíveis no Explorer, fáceis de versionar ou sincronizar.                  |
| Outros dados        | JSON por chave em `userData/data` via IPC                                | Sobrevive a limpeza de cache; um arquivo por store.                                              |
| Navegação           | Store `useNav`, sem router                                               | São seis telas fixas; ferramentas já visitadas ficam montadas para não perder o estado.          |
| Testes              | Vitest (lógica pura e serviços) + ponta a ponta com Playwright (`e2e/`)  | Rápido, mesmo config do Vite; o e2e abre o app de verdade.                                       |

## Camadas e fronteiras

O código está em camadas. Cada uma só importa as de baixo, e o ESLint (`no-restricted-imports` em `eslint.config.mjs`) acusa erro quando alguém atravessa uma fronteira, com a mensagem dizendo o caminho certo.

```
src/
  shared/      regras puras (horas, SQL, rede, propostas...). Sem Electron, sem Node, sem React.
  main/
    ipc/       register-*.ts: recebe o pedido da janela, valida e chama o serviço. Fino.
    services/  regras com disco, rede e banco. Sem Electron (exceto html-pdf, report-pdf e app-env).
  preload/     window.api, a única ponte entre a janela e o processo principal.
  mcp/         servidor MCP das Horas: roda fora do Electron.
  renderer/src/
    lib/         utilitários genéricos (markdown, chat, toast, langkit...). Não conhece ninguém acima.
    components/  peças de interface genéricas (botões, editor, chat). Não conhece ferramentas.
    platform/    serviços do app inteiro: biblioteca de arquivos e aparência (tema, marca).
    features/    uma pasta por ferramenta. Uma só usa a outra pela API pública (index.ts).
    app/         a casca: menu, paleta, início, navegação e a raiz de composição (views.tsx).
```

| De → para        | Pode                                             | Não pode                                               |
| ---------------- | ------------------------------------------------ | ------------------------------------------------------ |
| `shared/`        | outros arquivos de `shared/` (caminho relativo)  | Electron, Node, React, `@/…`                           |
| `main/services/` | `shared/`, outros serviços                       | Electron (salvo as 3 exceções), `ipc/`, interface      |
| `renderer/**`    | `window.api` via `lib/api.ts`                    | Electron, Node, `main/`, `preload/`                    |
| `lib/`           | `@shared/*`, outros `lib/`                       | `components/`, `platform/`, `features/`, `app/`        |
| `components/`    | `lib/`, navegação do `app/`                      | `features/`, `platform/`                               |
| `platform/`      | `lib/`, `components/`, navegação do `app/`       | `features/`                                            |
| `features/x`     | `@/features/y` (index) e `@/features/y/manifest` | `@/features/y/qualquer-outro-arquivo`, casca do `app/` |

"Navegação do `app/`" = `nav-store`, `settings-nav`, `tool-context`, `tools`, `tool-types`. O resto do `app/` (App, views, Rail, Home, paleta, cores) é a casca e só ela usa.

### Cada ferramenta: `manifest.ts` + `index.ts`

- `manifest.ts`: só dados. Rótulo, atalho, grupo do menu, ícone, descrição, área da biblioteca e a cor (`hue: { light, dark }`, em `R G B`). Menu, Início, paleta e atalhos leem daqui sem carregar a tela.
- `index.ts`: a API pública. Sempre exporta `View` (a tela) e `manifest`; exporta `SettingsPanel` se tiver seção nos Ajustes, e o que outras partes usam (ex.: `useHours`, `useTimer`). O que não está no `index.ts` é interno da ferramenta.
- `app/tools.ts` junta os manifestos na ordem do menu e deriva o tipo `ToolId`. `app/views.tsx` liga cada id à `View` e entrega à tela de Ajustes as seções das ferramentas (`SettingsTool` recebe `panels` por propriedade e não importa nenhuma ferramenta).
- Janela estreita: abaixo de 1120 px a lateral vira só ícones, e todo `ResizablePane` cede até `min` para o conteúdo ao lado ficar com pelo menos `rest` px (a largura escolhida volta quando a janela cresce). `e2e/janela.e2e.cjs` abre as 18 telas em 960 x 620 e acusa o que ficar cortado.
- A ordem, os grupos, o que está recolhido e o que está escondido ficam em `app/menu-store.ts` (chave `menu`). As regras são puras, em `app/menu-groups.ts` (com testes): `cleanGroups` garante que cada tela apareça uma vez só, e uma tela nova entra no grupo do manifesto. `app/menu-drag.ts` é o arraste, o mesmo na lateral e em Ajustes.
- `app/tool-hues.ts` transforma as cores dos manifestos nas variáveis `--hue-<id>` e troca de tom quando o tema muda. Não há cor de ferramenta escrita no CSS.
- `app/tools.test.ts` confere que toda pasta de `features/` tem `manifest.ts` e `index.ts`, está no registro, não repete id nem atalho e tem cores válidas.

### Telas em arquivos separados: `view.ts`

Cada ferramenta tem um `view.ts` que só reexporta a tela (`export { XTool as default }`). `app/views.tsx` carrega esse arquivo com `React.lazy` na primeira vez que a ferramenta é aberta: o app abre só com o Início (o arquivo inicial caiu de 3,6 MB para cerca de 630 KB). Antes de mostrar a tela, `storesReady()` (`lib/persist-storage.ts`) espera o estado salvo dela ser lido do disco, para a tela não começar vazia. Só `app/` importa `@/features/*/view`.

Para não aparecer "Abrindo…":

- `main.tsx` espera a tela da ferramenta que vai reabrir (`prepareStartupView`, no máximo 1,5 s) antes de desenhar a janela, que já surge pronta.
- Depois de aberto, `preloadViews` carrega as outras telas em segundo plano, uma por vez, quando a janela está ociosa.
- Tela já carregada é montada direto, sem `Suspense`: o React segura o fallback por pelo menos 300 ms sempre que uma tela suspende, mesmo que ela fique pronta antes. Isso fazia toda primeira abertura levar cerca de 350 ms; agora leva de 15 a 60 ms.
- Se alguma tela ainda não chegou, o fallback fica em branco e só mostra "Abrindo…" depois de 400 ms.

### Dentro de uma ferramenta

A tela principal (`<Nome>Tool.tsx`) só monta as partes; painéis e diálogos ficam em `components/`, constantes e regras pequenas em `<nome>-ui.ts`, e o estado em `<nome>-store.ts`. Ex.: `features/http/` = `HttpTool.tsx` + `components/ResponsePanel.tsx`, `components/EnvironmentsDialog.tsx`, `components/VariablesPanel.tsx` + `http-ui.ts` + `http-store.ts`.

### Peças compartilhadas que antes eram repetidas

- `shared/net.ts`: o que é "esta máquina" (`isLoopbackHost`, `isLoopbackUrl`, `isLocalHttpUrl`). Usado pela segurança da janela, pelo HTTP, pelo SQL, pelos Projetos e pelos links do markdown.
- `lib/chat.ts` + `components/chat/` (`ActivityLine`, `ModelText`): mensagens, eventos e a linha de atividade, comuns ao Assistente e ao agente SQL.
- `lib/markdown.ts`, `lib/wiki-markdown.ts`, `lib/json-tools.ts`, `lib/langkit/`: antes moravam dentro de uma ferramenta e eram importados por outras.
- `main/services/sql/sql-runner.ts`: tudo o que uma consulta SQL passa (sessão, trava, histórico, cancelar, encerrar ao fechar), testável sem Electron. `ipc/register-sql.ts` só valida e repassa.
- `main/services/assistant-tools/`: as ferramentas do assistente por assunto (`files`, `hours`, `repos`, `claude-code`, `proposals`, `projects`, `scope`), com o contexto comum em `context.ts`.

## Fronteira de segurança

- `contextIsolation`, `sandbox` e sem `nodeIntegration` na janela.
- A interface só fala com o processo principal pelo objeto `window.api` (preload), tipado por `DevSuiteApi` em `src/shared/ipc.ts`.
- Caminhos da biblioteca trafegam **relativos à área**. `LibraryService.resolve` recusa qualquer caminho que saia da pasta da área (`..`, absolutos).
- Arquivos fora da biblioteca só são lidos quando o usuário os escolhe num diálogo nativo; a interface nunca envia caminho absoluto para leitura.
- Markdown renderizado passa por DOMPurify; o destaque de sintaxe escapa todo o texto.
- CSP no `index.html` bloqueia scripts externos.

## Fluxos entre ferramentas

- **Abrir arquivo** (paleta, recentes): `useNav.openFile(area, path)` → a ferramenta dona reage via `useOpenRequest`.
- **Enviar para**: `useNav.send({ to, content, format })` → a ferramenta destino recebe via `useTransfer`.
- **Renomear/mover**: o store da biblioteca dispara `library:path-changed`; quem tem um arquivo aberto atualiza o caminho com `usePathChange`.

## Horas e o servidor MCP

- As regras (validação, contas do mês, o que cada cobrança mostra) ficam em `src/shared/hours.ts`, sem Node nem DOM. Interface, processo principal e MCP usam o mesmo arquivo.
- `HoursService` (`src/main/services/hours-service.ts`) é o único que lê e grava `Horas/`. Não depende do Electron e não guarda nada em memória: cada alteração relê o arquivo, muda e regrava com arquivo temporário + rename. Por isso o app e o servidor MCP podem rodar ao mesmo tempo, cada um no seu processo.
- O servidor MCP (`src/mcp/`) é um programa separado, empacotado com esbuild em `out/mcp/horas-mcp.cjs` (um arquivo só, com o SDK dentro) e iniciado pelo Claude com `node`. No instalador ele fica fora do `.asar` (`asarUnpack`).
- O observador da biblioteca avisa a interface quando algo muda em `Horas/` (evento `hours:changed`), então o que o Claude lança aparece sem recarregar.
- O PDF usa a própria interface: o processo principal abre uma janela oculta em `#report?project=…&month=…`, que mostra só o componente `ReportDocument` (o mesmo da pré-visualização), e chama `printToPDF`.

## Assistente

- Roda inteiro no processo principal (`ipc/register-assistant.ts`): a interface manda a conversa e recebe eventos (`text`, `activity`, `done`, `error`). A chave do OpenRouter fica em `safeStorage` e nunca cruza o IPC de volta.
- `services/assistant-service.ts` é o laço com o modelo (`streamText` do AI SDK); `services/assistant-tools/` define as ferramentas (um arquivo por assunto); `services/assistant-sandbox.ts` é a única porta para o disco.
- As regras de alcance e os testes de fuga estão descritos em [ASSISTENTE.md](ASSISTENTE.md). Quem mexer nas ferramentas não deve usar `fs` direto: só a cerca.
- `ai` e `@openrouter/ai-sdk-provider` são só ESM, por isso ficam em `devDependencies`: assim o electron-vite os empacota dentro de `out/main` em vez de deixá-los como `require`.

## Temas e cores

- As cores são variáveis CSS (`--bg`, `--surface-1`, `--ink`, `--accent`, `--ok`…) definidas por tema em `styles/globals.css`, no formato `R G B`. O Tailwind lê essas variáveis no bloco `@theme inline` do mesmo arquivo (o `inline` faz cada tela usar a cor dela, `--hue`), então `bg-surface-1` ou `text-danger/80` funcionam em qualquer tema.
- Não use cores fixas (hex) em componentes. Para SVG e estilos em linha, use `rgb(var(--accent))`.
- `platform/appearance/appearance-store.ts` guarda o tema, aplica `data-theme` no `<html>` e avisa o processo principal (controles nativos e fundo da janela).
- Para miniaturas de um tema dentro de outro, basta `data-theme="papel"` no elemento.
- **Um pouco de cor.** Cada ferramenta tem uma cor, no `manifest.ts` dela (um tom para o tema claro e outro para os escuros). `app/tool-hues.ts` cria `--hue-<id>` no `<html>`, e o `App` envolve cada tela com `data-tool="<id>"` e `--hue` igual à cor dela; no Tailwind isso é `text-hue`, `bg-hue/10`, `border-hue`. Regra: a cor aparece só no ícone da barra lateral, no selo do título (`PageHeader` lê a ferramenta de `ToolContext`), na aba ativa (`Tabs`) e no elemento principal da tela (anel do Foco, nota aberta, pasta escolhida). O botão principal (`variant="primary"`) continua no destaque do tema; `variant="hue"` é para a única ação principal de uma tela que pede a cor dela (Começar foco).
- **Tags** usam `<Tag name>` (`components/ui/Tag.tsx`): 7 tons (`.tag-tone-0…6`), escolhidos pelo nome em `lib/tag-tone.ts`, então a mesma tag tem a mesma cor em todo o app.

## Como adicionar uma ferramenta

1. Crie a pasta `src/renderer/src/features/<id>/` com:
   - `manifest.ts`: `export const manifest = { id: '<id>' as const, label, shortcut, group, icon, description, area?, hue? } satisfies ToolManifest`.
   - `<Nome>Tool.tsx`: a tela. Começa com `<PageHeader title context actions menu />` (no máximo uma ação `primary` e uma comum; o resto vai em `menu`). Painéis e diálogos em `components/`.
   - `index.ts`: `export { <Nome>Tool as View } from './<Nome>Tool'` e `export { manifest } from './manifest'`, mais o que outras partes precisarem usar.
2. Ponha o manifesto em `TOOLS` (`app/tools.ts`, na posição do menu) e a tela em `VIEWS` (`app/views.tsx`). O TypeScript acusa se faltar a tela de um id; `app/tools.test.ts` acusa se a pasta não estiver no registro.
3. Ajustes: exporte `SettingsPanel` no `index.ts`, acrescente o id da seção em `app/settings-nav.ts` e a seção em `SETTINGS_PANELS` (`app/views.tsx`).
4. Se ela salva arquivos, adicione a área em `src/shared/library.ts` (`LIBRARY_AREAS` e `AREA_FOLDER`) e use `<LibraryTree area="...">`.
5. Se ela precisa do sistema (disco, rede, banco): regra em `main/services/`, IPC fino em `main/ipc/register-<id>.ts`, tipos em `shared/ipc.ts` e a ponte em `preload/`. Nunca importe Electron nem Node na interface.
6. Atalho de menu em `src/main/menu.ts`.
7. Teste: unidade ao lado do arquivo (`*.test.ts`) e, se for uma tela nova, um `e2e/<id>.e2e.cjs` (veja `e2e/README.md`).

## Origem do código

- `lib/langkit/langkit.js`: o `languages.js` do Visualizador de JSON, mantido em JavaScript com tipos em `langkit.d.ts` (é grande e já funcionava).
- `lib/json-tools.ts`: funções puras do `renderer.js` do Visualizador de JSON, reescritas em TypeScript.
- `features/xml/lib/xml.ts`: `validators.js` e `xml-parser.js` do Visualizador XML em TypeScript.
- `features/diagrams/`: o SqlDraw quase inteiro, com tema escuro, salvamento na biblioteca e diálogos do app.
- `features/focus/`: Pomodoro, tarefas, floresta e ajustes do Dev Work Focus, reescritos como componentes. `Ctrl+Shift+F` começa, pausa ou retoma o foco só com a tela Foco aberta (o app não registra atalhos globais).
- `features/plan/`: o Plano (dia e semana). As atividades são as mesmas tarefas do Foco (`useTasks`), com campos opcionais: dia, parte do dia, duração, categoria e repetição semanal. O store dele guarda só as categorias (`fronts` no código e no arquivo: antes eram "frentes de trabalho") e o tempo disponível. A cor de cada uma sai de `front-tone.ts`; a largura das colunas da semana fica em `useLayout`, por dia da semana. `plan-logic.ts` é puro e testado: calendário, feriados nacionais e o campo único ("revisar contrato 45min amanhã #portal"). "Fechar o dia" lança nas Horas por `api.hours`, uma atividade por vez, sem repetir as já lançadas.
- `features/code/snippets/`: os snippets (`snippets.json` com os embutidos), na aba Snippets do Código; a paleta `Ctrl+K` também copia qualquer um.

## Limitações conhecidas

- Validação por XSD não foi trazida: no app antigo dependia de `libxmljs2`, que não estava instalado. As regras do convênio em JSON cobrem os casos de uso atuais.
- O bloqueio de sites no foco total é um lembrete visual (como no app original), não um bloqueio de rede.

## Wiki (cofre do Obsidian)

- Área `wiki` da biblioteca (`Wiki/`). Cada pasta de primeiro nível é um cofre (`programmer/`, `others/`). Os arquivos continuam sendo os do Obsidian: dá para abrir a mesma pasta no Obsidian.
- `lib/wiki-markdown.ts` (com testes) converte o Markdown do Obsidian antes do `marked`: `![[imagem|300]]`, `[[nota#título|texto]]`, `==marcado==`, callouts e blocos ```mermaid. Nada é aplicado dentro de código.
- `resolveWikiTarget` acha o arquivo como o Obsidian: relativo à nota, a partir do cofre, ou só pelo nome (preferindo o mesmo cofre e a pasta mais próxima).
- Imagens vêm por `library.asset` (data URL, só extensões de imagem, até 15 MB); imagens `https:` carregam direto (CSP `img-src … https:`).
- Link para nota que não existe cria a nota na mesma pasta, como no Obsidian.

## Docs (documentos técnicos)

- Área `docs` da biblioteca (`Docs/`). Cada documento é um `.md` com cabeçalho (`tipo`, `status`, `autor`, `criado`, `tags`, `descricao`); o título é o nome do arquivo e a pasta é a pasta em disco. `shared/docs.ts` (com testes) lê e grava o cabeçalho, preenche modelos, compara o documento com o modelo (seção preenchida, ainda com o texto do modelo, ou faltando) e converte o JSON do app antigo.
- Os 31 tipos vieram do Tech Lead Docs: `shared/doc-types.ts` tem a lista curta (sigla, nome, categoria e as cores do PDF) e `features/docs/data/doc-guide.json` tem o guia e o modelo de cada tipo, carregado sob demanda. Modelos do usuário são arquivos em `Docs/Modelos/` (tipo `CUSTOM:<nome>`), com `{{title}}`, `{{author}}`, `{{date}}`.
- Tela (`features/docs/`): lista compacta que fecha com `Ctrl+B`, uma linha de cabeçalho do documento com Estrutura, Anexos e Detalhes em caixas por cima do texto, quatro modos (Leitura, Editar com Live Preview, Lado a lado, Markdown) e modo foco (`Ctrl+Shift+F`, `Esc` sai).
- Imagens coladas ou arrastadas vão para `anexos/` ao lado do documento (`library.saveAsset`: só imagem, até 15 MB, nome único).
- PDF (`main/services/docs-pdf.ts`): mesma capa do app antigo. A interface manda o HTML já sanitizado, com imagens embutidas e Mermaid desenhado no tema claro; a janela do PDF roda sem JavaScript e com CSP que só aceita imagens `data:`.
- Importação (`main/services/docs-import.ts`, com testes): lê a pasta do Tech Lead Docs sem alterar nada nela, converte cada `<id>.json`, copia `.attachments/<id>/` para `anexos/` e guarda o `id` no cabeçalho para não importar duas vezes.

## Propostas e orçamentos

- Dados em `Propostas/propostas.json`, dentro da biblioteca (entra no backup). `shared/proposals.ts` (com testes) tem os tipos, as contas (por hora = horas × valor; por etapa = soma dos valores; valor fixo = total fechado), a numeração por ano, a validade e a conferência do arquivo, usada tanto pela interface quanto pelo processo principal.
- `main/services/proposals-service.ts` lê e grava o arquivo inteiro (temporário + rename, uma gravação por vez). A interface (`features/proposals/`) guarda a lista em memória e grava meio segundo depois de cada mudança.
- PDF: `main/services/proposals-pdf.ts` monta a página a partir dos dados (todo texto do usuário é escapado) com a identidade do relatório de horas, e `html-pdf.ts` imprime numa janela oculta sem JavaScript. O mesmo `html-pdf.ts` serve ao Docs.
- Aprovar trava a proposta, guarda o dia (`approvedAt`, que dá o gráfico do ano; nas aprovadas antes de existir vale o dia da emissão) e uma cópia do PDF em `Propostas/PDF/`. "Cobrar por e-mail" só abre um `mailto:` já escrito: o app não envia nada. "Criar projeto nas Horas" usa o mesmo `hours.saveProject` da tela de Horas.

## Projetos (repositórios, comandos e acessos)

- A lista de pastas por cliente fica em `%APPDATA%` (chave `projects`), fora da biblioteca: são caminhos deste computador. Uma pasta só entra pelo seletor do sistema e precisa ter ao menos um repositório git.
- `main/services/repo-status.ts` só lê: `git status --porcelain=v2 --branch` e `git log -1`, via `execFile` (sem shell). O app não faz commit, pull nem push. `shared/projects.ts` (com testes) interpreta a saída.
- Comandos: os scripts do `package.json` (com o gerenciador detectado pelo lockfile), `docker compose up/down` quando há compose, e os comandos que o usuário cadastra por repositório. `process-runner.ts` roda com shell na pasta do repositório, sem as variáveis `OPENROUTER_*`, guarda o fim da saída, acha o endereço local anunciado e mata a árvore de processos ao parar e ao fechar o app (`taskkill /T /F` no Windows, grupo de processos nos outros). Só roda em repositórios que a varredura encontrou; um caminho qualquer vindo da interface é recusado.
- Acessos: chave `accesses` nos dados da biblioteca (`.devsuite`, entra no backup, fora do alcance do assistente). Guarda sistema, ambiente, login e onde a senha está. `looksSecret` recusa campo com cara de senha, token ou chave. O aviso de "arquivos com cara de senha" olha só os nomes dos arquivos nas pastas do cliente.

## Cliente HTTP

- Requisições em arquivos `.http` na área `HTTP/` da biblioteca (formato do REST Client: `###`, método e endereço, cabeçalhos, linha vazia, corpo, `{{variavel}}`). `shared/http.ts` (com testes) interpreta o arquivo, troca variáveis e monta o curl.
- Ambientes na chave `http-environments` (`.devsuite`). Um segredo é sempre `env:NOME`: o valor fica no `.env` do app e é lido só pelo processo principal, a cada envio (`app-env.ts`). A tela recusa salvar valor com cara de segredo escrito direto.
- `main/services/http-service.ts` (com testes) envia do processo principal: 30 s de limite, corpo até 5 MB, sem seguir redirecionamento (levaria o `Authorization` para outro endereço), e tira os valores dos segredos de tudo o que volta para a tela. Pede confirmação antes de: método que altera dados em ambiente de produção; segredo indo por `http` para fora da máquina; segredo indo para um endereço que não está nas variáveis do ambiente. `OPENROUTER_*` nunca pode ser usado.
- O histórico fica só na memória. A pasta `HTTP/` é fechada para o assistente (`closedTop` na cerca, com teste).

## Cliente SQL

Ver [SQL.md](SQL.md). Resumo: `shared/sql.ts` (tipos, leitor de SQL que separa comandos e diz se algo altera dados, máscaras), `main/services/sql/` (conexões + cofre, drivers `mysql2`/`pg` e SQLite (`node:sqlite` num processo separado: `src/main/sqlite-process.ts`), sessões, ferramentas do agente) e `main/ipc/register-sql.ts`. A tela (`features/sql/`) nunca recebe senha.

## Utilitários (aba do Código)

- `features/code/utils/` (com testes): gerador de senha, frase-senha, PIN e segredos (`password.ts`, sorteio com `crypto.getRandomValues` e rejeição para não ter viés), JWT, Base64, hash, timestamp, regex e comparação de `.env` só pelos nomes (`codecs.ts`), e leitura de cron (`cron.ts`).
- Nada dessa aba é guardado: a senha vive só no estado da tela, e copiar agenda a limpeza da área de transferência em 30 s (se ela ainda tiver a senha).

## Texto em Markdown (Wiki, Docs e Notas)

- `components/editor/live-preview.ts` é o modo Editar da Wiki e do Docs. As cores dos blocos de código saem de `languages.ts` (as linguagens menos comuns são carregadas só quando uma nota usa), e `code-blocks.ts` põe a linguagem e o botão de copiar, no editor e na leitura.
- `components/editor/text-menu.tsx` é o menu do botão direito; os comandos ficam em `markdown-commands.ts`. Com o editor em foco, `Ctrl+B` é negrito; fora dele, esconde as pastas.
- Nas Notas, o arquivo decide o editor: `.md` usa o mesmo Live Preview da Wiki; o resto usa `NoteTextEditor.tsx`, que troca entre texto comum e código sem recriar o editor. O tipo de um `.txt` vem de `guessNoteType` (na dúvida, texto) e pode ser trocado na barra de baixo. O que é título, data ou comando é decidido em `lib/note-text.ts` (puro, com testes); `note-colors.ts` só pinta, e o arquivo não muda.
- Imagem colada ou arrastada: `platform/library/images.ts`. Na Wiki ela vai para a pasta do cofre que já tem mais imagens (a que o Obsidian usa), com o nome que ele daria, e entra como `![[nome]]`. Em Docs e Notas, vai para `anexos/` ao lado do arquivo.

## Mermaid

- `lib/mermaid.ts` carrega o pacote `mermaid` (oficial) só na primeira vez, com `securityLevel: 'strict'` e as cores tiradas das variáveis do tema. As renderizações passam por uma fila (o Mermaid não aceita duas ao mesmo tempo).
- `components/MermaidView.tsx` desenha um diagrama; a aba Mermaid de Diagramas (`features/diagrams/mermaid/`) e a Wiki usam o mesmo código. A prévia das Notas também desenha blocos ```mermaid.
- Arquivos `.mmd` em `Diagramas/`; os modelos estão em `features/diagrams/mermaid/templates.ts`.
