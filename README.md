# All in One Dev

Um app desktop (Windows, macOS e Linux) que junta num lugar só as ferramentas do dia a dia de quem programa: registro de horas com relatório em PDF, assistente de IA que trabalha nos seus arquivos, notas, wiki no formato do Obsidian, documentos técnicos, foco (Pomodoro), propostas, painel dos repositórios, cliente HTTP, cliente SQL, formatador de código, visualizador de XML e diagramas de banco.

**Página do projeto:** [joao5142.github.io/all-in-one-dev](https://joao5142.github.io/all-in-one-dev/)

Tudo o que você cria fica em **pastas e arquivos comuns no seu computador** (Markdown, JSON, `.http`). Nada vai para a nuvem, a não ser o que você mandar ao modelo de IA, e só se configurar uma chave.

![Tela inicial, tema escuro (Grafite)](docs/screenshots/escuro/01-inicio.png)

![Tela inicial, tema claro (Papel)](docs/screenshots/claro/01-inicio.png)

Cada tela aparece nos dois temas: primeiro o escuro (Grafite), logo abaixo o claro (Papel).

**Sumário:** [Ferramentas](#ferramentas) · [Requisitos](#requisitos) · [Rodar no seu computador](#rodar-no-seu-computador) · [Gerar o app (instalador)](#gerar-o-app-para-voc%C3%AA) · [Configuração](#configura%C3%A7%C3%A3o-env) · [Onde ficam os dados](#onde-ficam-os-seus-dados) · [Testes](#testes) · [Código](#estrutura-do-c%C3%B3digo) · [Contribuir](#como-contribuir) · [Licença](#licen%C3%A7a)

## Ferramentas

| Ferramenta     | Atalho   | O que faz                                                                                |
| -------------- | -------- | ---------------------------------------------------------------------------------------- |
| **Início**     | `Ctrl+0` | O que fazer agora, o que espera você em cada ferramenta e onde você parou                |
| **Plano**      |          | A semana e as atividades do dia; o que foi feito vira lançamento nas Horas               |
| **Horas**      | `Ctrl+6` | O que foi feito em cada projeto, mês a mês, e relatório em PDF com a sua marca           |
| **Assistente** | `Ctrl+7` | Chat com IA que lê e organiza seus arquivos, só dentro da biblioteca                     |
| **Notas**      | `Ctrl+4` | Notas em Markdown, texto ou código, com pastas, tags, busca e índice                     |
| **Wiki**       | `Ctrl+8` | Cofres do Obsidian: `[[links]]`, imagens, Mermaid, índice e "Citada em"                  |
| **Docs**       | `Ctrl+9` | Documentos técnicos com modelo (ADR, RFC, postmortem, runbook…) e PDF                    |
| **E-mail**     | menu     | Todas as contas (Gmail e IMAP): pessoas primeiro, avisos à parte, com ligação ao Plano   |
| **Foco**       | `Ctrl+5` | Pomodoro, foco em tela cheia, tarefas e sequência de dias                                |
| **Propostas**  | menu     | Orçamentos escritos na própria folha do cliente, com PDF e a situação de cada um         |
| **Projetos**   | menu     | Estado do git de todos os repositórios e comandos em um clique                           |
| **HTTP**       | menu     | Requisições em arquivos `.http`, ambientes e segredos lidos do `.env`                    |
| **SQL**        | menu     | Cliente MySQL, PostgreSQL e SQLite com travas para produção e um agente de IA só leitura |
| **Transferir** | menu     | Arquivos entre o computador e o celular pelo Wi-Fi, por QR code, sem instalar nada       |
| **Código**     | `Ctrl+1` | Formatar, validar e comparar JSON, SQL, JS/TS, HTML, XML, CSS, YAML e Markdown; snippets |
| **XML**        | `Ctrl+2` | Árvore, XPath, resumo, conversão para JSON e validação (inclui o padrão TISS)            |
| **Diagramas**  | `Ctrl+3` | Diagrama de banco a partir de SQL/DBML e diagramas Mermaid                               |

E ainda: paleta de comandos (`Ctrl+K`), Ajustes (`Ctrl+,`), menu na ordem e nos grupos que você quiser, só com o que você usa, três temas (Grafite, Papel e Meia-noite), ícone na bandeja (com foco rápido de 15, 25 ou 50 min) e backup automático.

### Horas

![Horas, tema escuro (Grafite)](docs/screenshots/escuro/02-horas.png)

![Horas, tema claro (Papel)](docs/screenshots/claro/02-horas.png)

- Cada projeto escolhe a cobrança: **por hora** (horas × valor), **valor fixo** ou **só registro**.
- Um lançamento tem título, descrição em Markdown e, se quiser, um período (férias, folga).
- **Exportar PDF do mês** mostra a folha antes de salvar. Marca, nome, CNPJ, e-mail e cor ficam em "Dados do relatório".
- **Horas orçadas:** uma barra mostra as horas lançadas no projeto contra as orçadas, que vêm da proposta aprovada ou de um número seu. Avisa ao chegar em 80% e ao passar.
- **Claude preenchendo as horas (MCP):** o app traz um servidor MCP para o Claude Code ou o Claude Desktop listar e lançar horas nos mesmos arquivos. Em **Ajustes → Horas e relatório → Claude (MCP) → Como conectar** aparecem o comando e o trecho de configuração prontos, com os caminhos da sua máquina. Detalhes em [docs/HORAS.md](docs/HORAS.md).

### Assistente

![Assistente, tema escuro (Grafite)](docs/screenshots/escuro/03-assistente.png)

![Assistente, tema claro (Papel)](docs/screenshots/claro/03-assistente.png)

- Usa qualquer modelo do [OpenRouter](https://openrouter.ai) que aceite ferramentas (o padrão é `google/gemini-2.5-flash-lite`).
- Lê, cria, edita e apaga **somente dentro da pasta da biblioteca**. Quem garante isso é o app, não o modelo: caminho para fora, `..`, atalho ou junção são recusados.
- Apagar manda para a lixeira, e a versão anterior de um arquivo sobrescrito é guardada.
- `.env`, chaves e `.git` nunca são abertos, e senhas no meio de um texto saem como `[OCULTADO]` antes de ir ao modelo.
- Pode **ler** (nunca alterar) repositórios que você autorizar e o histórico do Claude Code, para montar o relatório do mês.
- **O que ele faz** (no rodapé do chat) lista tudo o que ele consegue fazer.

Detalhes e as regras de alcance em [docs/ASSISTENTE.md](docs/ASSISTENTE.md).

### Notas, Wiki e Docs

![Notas, tema escuro (Grafite)](docs/screenshots/escuro/04-notas.png)

![Notas, tema claro (Papel)](docs/screenshots/claro/04-notas.png)

![Wiki, tema escuro (Grafite)](docs/screenshots/escuro/05-wiki.png)

![Wiki, tema claro (Papel)](docs/screenshots/claro/05-wiki.png)

![Docs, tema escuro (Grafite)](docs/screenshots/escuro/06-docs.png)

![Docs, tema claro (Papel)](docs/screenshots/claro/06-docs.png)

- **Notas:** pastas e subpastas de verdade, que abrem no lugar e aceitam arrastar, tags no cabeçalho do arquivo (`tags: [api, ideia]`). As de Markdown são escritas já formatadas, como no Obsidian; as de texto comum ganham cor em títulos, links, datas e comandos sem mudar o arquivo; e as de código usam as cores da linguagem, mesmo salvas como `.txt`.
- **Wiki:** abre um cofre do Obsidian como ele é: `[[nota]]`, `[[nota#título|texto]]`, `![[imagem.png|300]]`, `==marcado==`, callouts, tarefas clicáveis e blocos ` ```mermaid `.
- **Docs:** 31 modelos (ADR, RFC, postmortem, runbook…), situação (rascunho, em revisão, aprovado…), conferência das seções, anexos e PDF com capa. Seus próprios modelos ficam em `Docs/Modelos`.

### Foco

![Foco, tema escuro (Grafite)](docs/screenshots/escuro/07-foco.png)

![Foco, tema claro (Papel)](docs/screenshots/claro/07-foco.png)

Pomodoro com pausas curtas e longas, foco em tela cheia, tarefas com prioridade e `#tags`, uma árvore que cresce a cada sessão e a sequência de dias. Ao terminar um foco, um aviso oferece lançar o tempo nas Horas (com a tarefa como título); nada é lançado sem você clicar.

### Propostas

![Propostas, tema escuro (Grafite)](docs/screenshots/escuro/08-propostas.png)

![Propostas, tema claro (Papel)](docs/screenshots/claro/08-propostas.png)

Proposta em etapas com horas e valor, entrada, prazo, contexto e o que fica fora do escopo. Gera PDF com a sua marca. A situação vai de rascunho a enviada e aprovada; aprovada, ela trava, guarda uma cópia do PDF e pode virar um projeto nas Horas com o mesmo valor por hora. A tela de entrada mostra quanto foi aprovado em cada mês, o que ainda pode entrar e a proposta que pede resposta primeiro.

### Projetos

![Projetos, tema escuro (Grafite)](docs/screenshots/escuro/09-projetos.png)

![Projetos, tema claro (Papel)](docs/screenshots/claro/09-projetos.png)

- Aponte uma pasta por cliente e o app acha os repositórios git dentro dela.
- Mostra branch, último commit e arquivos alterados. É só leitura: nunca faz commit, pull ou push.
- Os scripts do `package.json` e comandos seus viram botões, com a saída ao lado.
- **Acessos:** um mapa de onde está cada credencial por cliente (ex.: "Bitwarden › Cliente › AWS"). O app recusa guardar a senha em si.

### HTTP

![HTTP, tema escuro (Grafite)](docs/screenshots/escuro/10-http.png)

![HTTP, tema claro (Papel)](docs/screenshots/claro/10-http.png)

- Requisições em arquivos `.http` (o mesmo formato do REST Client do VS Code), uma pasta por cliente.
- Ambientes com variáveis (`{{baseUrl}}`). Segredos ficam só como **nome**: o valor é lido do `.env` do app na hora de enviar e nunca é salvo nem mostrado.
- Pede confirmação antes de chamar produção. Copia como curl e gera o tipo TypeScript da resposta.
- **Importar:** cole um cURL, uma especificação OpenAPI (JSON ou YAML) ou uma coleção do Postman e vira um arquivo `.http`. Tokens, chaves e senhas que estavam no texto viram variáveis (`{{token}}`) e não entram no arquivo.

### SQL

![SQL, tema escuro (Grafite)](docs/screenshots/escuro/11-sql.png)

![SQL, tema claro (Papel)](docs/screenshots/claro/11-sql.png)

- Conexões MySQL/MariaDB, PostgreSQL e **SQLite** (um arquivo `.sqlite`/`.db` deste computador) agrupadas por projeto e ambiente (local, dev, homologação, produção).
- SQLite roda num processo separado: nenhum comando abre ou cria outro arquivo (`ATTACH`, `VACUUM INTO`) nem carrega extensão, e uma consulta sem fim é encerrada no tempo sem travar o app.
- A senha fica no cofre do sistema (DPAPI no Windows, Keychain no macOS, libsecret no Linux) e nunca chega à tela.
- Cada aba tem um cadeado. Produção abre só leitura, e para alterar é preciso digitar "produção". Alterações rodam com **prévia** numa transação, e você confirma ou desfaz.
- Conexão fora deste computador exige SSL com certificado conferido.
- **Consultas salvas** (`Ctrl+S`) em `SQL/<projeto>/` na biblioteca, como arquivos `.sql` comuns. Aparecem na lateral e na busca `Ctrl+K`.
- **Exportar** o resultado em CSV, JSON ou Excel. Texto que começa com `=` nunca vira fórmula.
- **Diagrama do banco:** lê tabelas e relações e abre em Diagramas. **Comparar estruturas:** mostra tabelas, colunas e índices que faltam, sobram ou mudaram entre dois bancos (ex.: dev e produção).
- **Agente SQL:** lê o schema, roda SELECT só leitura, explica planos e devolve SQL para o editor. Colunas sensíveis (`cpf`, `email`…) chegam a ele mascaradas. Com o acesso **Propor alterações**, ele sugere UPDATE e afins, mas nunca executa: você clica em "Revisar e rodar com prévia", vê quantas linhas mudariam e confirma ou desfaz.

Detalhes em [docs/SQL.md](docs/SQL.md).

### Código, XML e Diagramas

![Código, tema escuro (Grafite)](docs/screenshots/escuro/12-codigo.png)

![Código, tema claro (Papel)](docs/screenshots/claro/12-codigo.png)

![XML, tema escuro (Grafite)](docs/screenshots/escuro/13-xml.png)

![XML, tema claro (Papel)](docs/screenshots/claro/13-xml.png)

![Diagramas, tema escuro (Grafite)](docs/screenshots/escuro/14-diagramas.png)

![Diagramas, tema claro (Papel)](docs/screenshots/claro/14-diagramas.png)

- **Código:** formatar, minificar, validar e comparar. Para JSON: árvore, estrutura, geração de TypeScript e JSON Schema, conversão para YAML/CSV. Também traz utilitários: gerador de senha, JWT, Base64, URL, UUID, regex, cron, hash, timestamp e comparar `.env`. Na aba Snippets ficam comandos de git, regex e outros trechos prontos para copiar, junto com os seus.
- **XML:** qualquer XML, com árvore marcando erros, código fonte, XPath, resumo e conversão para JSON. Arquivos TISS (padrão da saúde suplementar no Brasil) são reconhecidos sozinhos e validados com as regras TISS e regras próprias em JSON.
- **Diagramas:** tabelas e relações a partir de SQL ou DBML, com organização automática e exportação. A aba Mermaid faz sequência, fluxograma, classes, estados, ER, Gantt e mapa mental.

### Paleta, temas e logo

![Paleta de comandos, tema escuro (Grafite)](docs/screenshots/escuro/15-paleta.png)

![Paleta de comandos, tema claro (Papel)](docs/screenshots/claro/15-paleta.png)

![Ajustes, tema escuro (Grafite)](docs/screenshots/escuro/16-ajustes.png)

![Ajustes, tema claro (Papel)](docs/screenshots/claro/16-ajustes.png)

`Ctrl+K` acha qualquer ferramenta, arquivo, snippet ou ação, e também o texto de dentro de notas, Wiki, Docs, consultas salvas e requisições. Em **Ajustes → Aparência** ficam o tema (Grafite, Papel, Meia-noite ou seguir o sistema, que usa o Papel de dia), o tamanho do texto e a logo do menu, que pode ser texto ou imagem.

## Requisitos

Para **rodar a partir do código**:

| O quê                         | Versão                                                                     | Para quê                                                                  |
| ----------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| [Node.js](https://nodejs.org) | **22.13 ou mais nova**; recomendado **24** (veja `.nvmrc`)                 | Obrigatório. Com o Node 24, os testes do SQLite também rodam fora do app  |
| npm                           | **11.10 ou mais novo** (`npm -v`; para atualizar: `npm install -g npm@11`) | Obrigatório. As versões anteriores ignoram a espera de 7 dias do `.npmrc` |
| [Git](https://git-scm.com)    | qualquer recente                                                           | Clonar o projeto e usar a tela de Projetos                                |

Não há módulo nativo para compilar: você não precisa de Python, Visual Studio Build Tools nem Xcode.

Opcionais, só para algumas funções:

- **Chave do OpenRouter**: para o Assistente e o agente SQL. Sem ela, o resto do app funciona normalmente.
- **MySQL/MariaDB ou PostgreSQL**: para o cliente SQL com banco em servidor. Para **SQLite** não precisa de nada: basta o arquivo.
- **Claude Code ou Claude Desktop**: para lançar horas pelo Claude (MCP).

## Rodar no seu computador

```bash
git clone https://github.com/joao5142/all-in-one-dev.git
cd all-in-one-dev
npm ci                    # instala exatamente as versões do package-lock.json
cp .env.example .env      # no Windows (PowerShell): Copy-Item .env.example .env
npm run dev               # abre o app com recarga automática
```

Na primeira vez, o app pergunta qual pasta usar como **biblioteca** (o padrão é `Documentos/Dev Suite`). É lá que ficam suas notas, horas, documentos e o resto. Dá para trocar depois na tela inicial ou pela paleta.

Para o Assistente funcionar, preencha `OPENROUTER_API_KEY` no `.env` (crie a chave em [openrouter.ai/keys](https://openrouter.ai/keys)).

Outros comandos:

```bash
npm start          # abre o build de produção (depois de npm run build)
npm run check      # tipos + lint + testes de unidade (rápido, para o dia a dia)
npm run check:ci   # tudo o que o GitHub confere num pull request, menos os testes que abrem o app
npm run e2e        # build + testes que abrem o app de verdade
npm run format     # formata o código com Prettier
```

## Gerar o app para você

O instalador é gerado com o [electron-builder](https://www.electron.build). Rode o comando **no sistema de destino** (o instalador de macOS só sai num Mac, por exemplo):

```bash
npm run build:win     # Windows: instalador (.exe) e versão portátil
npm run build:mac     # macOS: .dmg e .zip, para chip Apple e Intel
npm run build:linux   # Linux: AppImage e .deb
```

Os arquivos saem em `release/<versão>/`. A versão vem do `version` do `package.json`.

**Atualizações:** o instalador do Windows e o AppImage se atualizam sozinhos a partir das [Releases](https://github.com/joao5142/all-in-one-dev/releases) do GitHub (Ajustes → Atualizações). Como publicar uma versão, o que é conferido e como ligar a assinatura estão em [docs/VERSOES.md](docs/VERSOES.md).

Bom saber:

- **O app ainda não é assinado.** No Windows, o SmartScreen avisa na primeira vez: clique em "Mais informações" e depois em "Executar assim mesmo". No macOS, abra com clique direito → **Abrir**, ou rode `xattr -dr com.apple.quarantine "/Applications/All in One Dev.app"`. Para distribuir para outras pessoas, configure a assinatura no `electron-builder.yml` ([guia](https://www.electron.build/code-signing)).
- **Linux (.deb):** o pacote `.deb` precisa de um mantenedor com e-mail. Ponha `"author": "Nome <email@exemplo.com>"` no `package.json`, ou `maintainer` em `linux` no `electron-builder.yml`.
- **Nome e ícone:** `productName` e `appId` ficam no `electron-builder.yml`. Os ícones ficam em `resources/icon.ico` (Windows) e `resources/icon.png` (macOS e Linux, 512×512 ou maior).
- **Travas de segurança:** depois de empacotar, `scripts/fuses.cjs` desliga no executável recursos do Electron que não são usados (rodar como Node, `--inspect`, etc.).
- No app instalado, o `.env` fica na pasta de dados do app (veja [abaixo](#onde-ficam-os-seus-dados)), não na pasta do código. Em Ajustes → Assistente, **Abrir .env** cria e abre esse arquivo para você.

## Configuração (`.env`)

Copie `.env.example` para `.env`. O arquivo está no `.gitignore` e o assistente do app nunca o lê. Uma variável de ambiente do sistema com o mesmo nome vence o arquivo.

| Variável                     | Obrigatória                      | O que é                                                                                        |
| ---------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------- |
| `OPENROUTER_API_KEY`         | para o Assistente e o agente SQL | Chave do OpenRouter                                                                            |
| `OPENROUTER_ASSISTANT_MODEL` | não                              | Modelo do Assistente. Quando definida, trava o campo em Ajustes                                |
| `OPENROUTER_SQL_MODEL`       | não                              | Modelo do agente SQL (padrão `anthropic/claude-sonnet-5.5`, sempre com retenção zero de dados) |
| `OPENROUTER_BASE_URL`        | não                              | Servidor compatível com o OpenRouter (proxy ou testes). Precisa ser HTTPS, salvo `localhost`   |
| outros nomes                 | não                              | Segredos usados pelo cliente HTTP (ex.: `API_TOKEN`), referenciados pelo nome nos ambientes    |

## Onde ficam os seus dados

**Biblioteca** (a pasta que você escolhe, padrão `Documentos/Dev Suite`):

```
Dev Suite/
├── .devsuite/    tarefas, snippets, ajustes do Foco, acessos, ambientes HTTP, config do backup
├── Notas/        notas .md/.txt/código, em quantas subpastas quiser
├── Wiki/         cofres do Obsidian
├── Docs/         documentos técnicos (anexos/ e Modelos/ dentro)
├── Horas/        horas.json e uma pasta por projeto com um JSON por mês
├── Propostas/    propostas.json e PDF/ com as aprovadas
├── HTTP/         arquivos .http, uma pasta por cliente
├── Codigo/       arquivos salvos no editor de Código
├── Diagramas/    diagramas de banco (*.sqldraw.json) e Mermaid (*.mmd)
└── XML/          arquivos XML e Regras/ de validação
```

São arquivos comuns: dá para abrir em qualquer editor, versionar com git ou sincronizar com Drive, OneDrive ou Dropbox. Mudanças feitas fora do app aparecem sozinhas.

**Pasta de dados do app** (conexões SQL, histórico, estado das telas, `.env` do app instalado):

| Sistema | Pasta                                     |
| ------- | ----------------------------------------- |
| Windows | `%APPDATA%\Dev Suite`                     |
| macOS   | `~/Library/Application Support/Dev Suite` |
| Linux   | `~/.config/Dev Suite`                     |

> O nome "Dev Suite" é do nome antigo do app e foi mantido para ninguém perder dados na troca.

**Backup:** na tela inicial, em Backup, escolha uma pasta. O app copia para lá tudo o que é novo ou mudou ao abrir, a cada 10 minutos e ao fechar. O backup nunca apaga nada.

## Segurança

Electron travado (sem Node na página, sandbox, sem abrir janelas ou sites), página sem acesso à internet, só protocolos criptografados para fora deste computador, consultas SQL preparadas e travas contra prompt injection nos agentes. O que protege cada coisa e o teste de cada item estão em [docs/SEGURANCA.md](docs/SEGURANCA.md).

Achou uma falha? **Não abra uma issue pública**: avise em particular pela aba Security do GitHub (Report a vulnerability). O passo a passo e o que conta como falha estão em [SECURITY.md](SECURITY.md).

## Testes

```bash
npm run check                # tipos + lint + 300+ testes de unidade
npm run e2e                  # build + 16 testes que abrem o app (Playwright)
npm run e2e:only -- docs     # só alguns, usando o build que já existe
npm run screenshots          # refaz as imagens deste README (tema escuro e claro) com dados de exemplo
```

Os testes de ponta a ponta e as capturas rodam numa pasta temporária: não encostam nos seus dados nem usam a sua chave. Os testes que precisam de MySQL e PostgreSQL são pulados se os bancos não estiverem configurados. Como configurar está em [e2e/README.md](e2e/README.md). No Linux sem tela, use `xvfb-run -a npm run e2e`.

## Estrutura do código

Electron 45 + React 19 + TypeScript 6 estrito, empacotado com electron-vite 6 (Vite 8). Estado em Zustand, estilo em Tailwind 4, editor CodeMirror 6, IA pelo AI SDK da Vercel.

```
src/
├── shared/            Regras puras usadas por todos (contrato IPC, horas, SQL, rede, propostas). Sem Electron, Node ou React
├── main/              Processo principal do Electron
│   ├── index.ts       Inicialização: janela, menu, bandeja, atalho global
│   ├── ipc/           register-*.ts: validam a entrada e chamam o serviço (finos)
│   └── services/      Regras com disco, rede e banco, testáveis sem Electron
├── preload/           Ponte segura: expõe só `window.api`
├── mcp/               Servidor MCP das Horas, empacotado à parte em out/mcp/
└── renderer/src/
    ├── lib/           Utilitários genéricos
    ├── components/    Componentes de interface reutilizáveis
    ├── platform/      Serviços do app inteiro: biblioteca de arquivos e aparência
    ├── features/      Uma pasta por ferramenta: manifest.ts (dados), index.ts (API pública), tela e components/
    └── app/           Casca: menu, paleta, início, navegação, registro e composição
e2e/                   Testes de ponta a ponta
scripts/               Travas do executável e capturas de tela
```

As camadas só importam as de baixo, e o `npm run lint` acusa quando alguém atravessa (ex.: uma ferramenta importando arquivo interno de outra). As regras, o motivo de cada uma e o passo a passo para **adicionar uma ferramenta** estão em [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Como contribuir

O projeto é aberto (licença MIT): faça um fork e mude o que quiser. Para mandar uma melhoria de volta, o caminho é este:

1. **Fork e clone.** Clique em "Fork" no alto da página do GitHub e clone o **seu** fork. Só o mantenedor grava no repositório original.
2. **Rode o app:** `npm ci` e `npm run dev` (veja [Rodar no seu computador](#rodar-no-seu-computador)).
3. **Crie um branch** a partir da `main`: `git checkout -b fix/nome-curto`.
4. **Faça a mudança com testes:** de unidade ao lado do arquivo (`*.test.ts`); tela nova também em `e2e/`. Textos da interface em português, diretos, sem jargão.
5. **Confira:** `npm run format` e `npm run check:ci`, que roda o mesmo que o GitHub confere em cada pull request (auditoria, tipos, lint, testes, formatação e build). Se mexeu em tela, rode também `npm run e2e`.
6. **Envie:** commit no padrão `tipo(escopo): o que muda` (ex.: `fix(wiki): nota abrindo vazia`), `git push` para o seu fork e abra o pull request para a `main`. A descrição já abre com um modelo para preencher.
7. **Depois:** o GitHub roda as verificações e o mantenedor revisa e faz o merge. Se pedirem ajuste, basta um novo commit no mesmo branch.

O passo a passo completo, com todos os comandos, os erros mais comuns e como manter o fork em dia, está no **[CONTRIBUTING.md](CONTRIBUTING.md)**.

Não programa? Também ajuda [abrir uma issue](https://github.com/joao5142/all-in-one-dev/issues/new/choose) contando um erro ou uma ideia. A issue é aberta neste repositório, não no fork, e não exige fork. Para falhas de segurança, siga o [SECURITY.md](SECURITY.md).

## Licença

[MIT](LICENSE) © 2026 João Paulo Ferreira Neto. Pode usar, copiar, modificar e distribuir, inclusive comercialmente, mantendo o aviso de copyright e a licença.

As dependências têm licenças próprias, todas permissivas (MIT, ISC, BSD, Apache-2.0 e MPL-2.0/Apache-2.0 no DOMPurify). As fontes Inter e JetBrains Mono usam a SIL Open Font License 1.1. A lista completa sai com `npx license-checker --production --summary`.
