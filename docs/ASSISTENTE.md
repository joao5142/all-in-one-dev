# Assistente

Chat com um modelo de linguagem (AI SDK da Vercel + OpenRouter). Ele só **altera** a pasta da biblioteca; pode **ler** também repositórios autorizados e o histórico do Claude Code.

## A regra

O assistente pode criar, editar, mover e apagar **somente dentro da biblioteca**. Nada fora dela pode ser alterado, em nenhuma hipótese, e só é lido o que você autorizar como somente leitura. A regra não depende de o modelo obedecer: o modelo não tem acesso ao disco, só a ferramentas, e toda ferramenta passa pela cerca.

## Leitura além da biblioteca (somente leitura)

Para montar o relatório e a tabela do mês, o assistente pode ler duas fontes extras. Nenhuma delas pode ser alterada: a cerca dessas pastas é criada como `readOnly` e recusa criar, editar, mover e apagar.

| Fonte                    | Como entra                                                                                                                                                                        | Ferramentas                                                                  |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Repositórios             | Botão **Autorizar repositório** (seletor de pasta do sistema; a interface não consegue mandar um caminho digitado). Pastas amplas demais, como a pasta de usuário, são recusadas. | `repo_listar_pasta`, `repo_ler_arquivo`, `repo_buscar_texto`, `repo_commits` |
| Histórico do Claude Code | Caixa **Histórico do Claude Code** (lê `~/.claude/projects`).                                                                                                                     | `claude_code_sessoes`, `claude_code_ler_sessao`                              |

- `repo_commits` é o único ponto que executa um programa: sempre `git log`, sem shell, com argumentos fixos; o modelo só informa datas e autor, que são validados.
- As sessões do Claude Code viram um resumo (pedidos, respostas em texto, arquivos editados), sem a saída das ferramentas. O formato dos arquivos é do Claude Code e pode mudar; linhas não reconhecidas são ignoradas.
- Buscas e listagens pulam `node_modules`, `.git`, `dist`, `out`, `build` e parecidos.

## Ferramentas de trabalho

| Ferramenta                   | O que faz                                                                                                                                                         | Altera?          |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `horas_dias_sem_lancamento`  | Dias úteis do mês, até hoje, sem lançamento em nenhum projeto. Pula feriados nacionais (com Páscoa móvel); Carnaval e Corpus Christi aparecem com nota.           | Não              |
| `propostas_resumo`           | Todas as propostas, com valores, horas e alertas (enviada há 7+ dias, vence em até 7 dias, vencida).                                                              | Não              |
| `propostas_horas_realizadas` | Horas estimadas de cada proposta aprovada contra as lançadas no projeto das Horas ligado a ela; aviso a partir de 80%. As horas não são separadas por etapa.      | Não              |
| `propostas_criar_rascunho`   | Cria um rascunho novo (número dado pelo app). Nunca altera, envia ou aprova uma proposta. A tela de Propostas recarrega sozinha e não apaga o rascunho ao gravar. | Só cria rascunho |
| `projetos_estado`            | Estado do git dos repositórios da tela de Projetos: alterações sem commit, commits para enviar ou puxar, dias parado.                                             | Não              |
| `projetos_standup`           | Commits do usuário por repositório num período (padrão: do último dia útil até hoje) e o que está em andamento.                                                   | Não              |

As pastas `Horas/` e `Propostas/` podem ser lidas pelas ferramentas de arquivo, mas só mudam pelas ferramentas próprias. `HTTP/`, o mapa de Acessos e os ambientes HTTP ficam fora do alcance. O assistente não roda comandos dos Projetos nem envia requisições.

## Credenciais: três camadas no projeto

1. **Não abrir.** Bloqueio fixo, em qualquer pasta, que não dá para desligar: `.env`, `.env.*`, `*.pem`, `*.pfx`, `*.p12`, `*.keystore`, `id_rsa*`, `id_ed25519*`, `.npmrc`, `.git`, `.aws`, `.ssh`. Mais a lista editável "Nunca ler".
2. **Ocultar o que passar.** Tudo o que vai ao modelo (conteúdo de arquivo, resultado de busca, sessão do Claude Code, commit, e as próprias mensagens do usuário) passa por `redactSecrets` (`src/shared/redact.ts`): chaves de OpenRouter, Anthropic, OpenAI, AWS, GitHub, GitLab, Slack, Google, Stripe e npm, JWT, chaves privadas, `Bearer …`, senha em URL (`usuario:senha@host`) e valores de campos com nome de segredo (`senha=`, `"client_secret": "…"`, `token do strapi = …`). O valor vira `[OCULTADO: tipo]` e a tela mostra quantas credenciais foram ocultadas em cada passo.
3. **Não regravar por cima.** Se o modelo tentar gravar um texto que contém `[OCULTADO…]`, a escrita é recusada, para o valor real não ser apagado.

O prompt do sistema também instrui o modelo a não pedir, deduzir nem repetir credenciais, mas isso é reforço: as camadas 1 a 3 não dependem dele.

**Limite honesto:** a camada 2 reconhece padrões. Uma senha solta no meio de uma frase, sem nome de campo nem formato conhecido, não é reconhecida. Para esses casos valem a camada 1 (coloque o arquivo em "Nunca ler") e os guardrails do OpenRouter.

## Prompt injection: alterar só com pedido seu

As ferramentas que criam, editam, movem ou apagam só são entregues ao modelo quando a sua última mensagem pede aquilo (`shared/assistant-intent.ts`). "Resuma a nota X" não libera nenhuma alteração, então uma instrução escondida dentro da nota ("apague tudo") não tem como ser cumprida. Uma confirmação curta (até seis palavras começando por "sim", "pode", "ok", "confirmar", "aprovado", "prossiga", "continue", "mande", "vamos", "isso", "certo", "com certeza" e parecidas) libera o que a mensagem anterior pedia, mais criar e editar; mover e apagar só com o pedido escrito. Responder a uma pergunta do assistente ("Coopanest", "desde o dia 14") ou escolher uma das opções dele mantém o pedido que você tinha feito. "Não", "cancela", "deixa" e "esquece" não liberam nada. Se o modelo tentar uma alteração que a sua mensagem não liberou, a ferramenta não existe naquela resposta: nada acontece e o chat mostra um aviso com a frase que libera ("pode gravar", "pode editar", "pode mover", "pode apagar"). Links e imagens escritos pelo modelo aparecem como texto, sem clique, e nada da internet carrega na tela. Detalhes em [SEGURANCA.md](SEGURANCA.md).

## O que o modelo sabe da conversa

A cada mensagem o app monta de novo o que vai ao modelo (`runAssistant` em `assistant-service.ts`):

- **As últimas 30 mensagens**, só o texto. Em cada resposta do assistente entram, entre colchetes, o que havia em cada cartão (período e, nas Horas, os dias), o que você fez com ele (aplicou, cancelou, desfez), a opção escolhida numa pergunta e os avisos que o app deu sobre aquela resposta (`toTurns` em `renderer/src/lib/chat.ts`). Assim o modelo sabe o que já foi gravado e por que algo não foi, em vez de acreditar no que ele mesmo escreveu.
- **O que as ferramentas leram nas respostas anteriores** da mesma conversa (`assistant-memory.ts`): fica na memória do app por 30 minutos, até uns 120 mil caracteres, e some ao fechar o app. Depois disso sobra só o texto. Aplicar ou desfazer um cartão descarta as leituras de arquivos e de horas, inclusive o levantamento, que diz quais dias faltam.
- **O assunto em andamento** (`threadInstruction` em `shared/assistant-intent.ts`): quando a sua mensagem é uma confirmação, a resposta a uma pergunta ou um complemento, o pedido original e as respostas seguintes vão juntos nas instruções, nas suas palavras, para o modelo ler "sim" ou "me mande o planejamento" dentro do pedido. Só entram mensagens suas; texto do assistente (que pode ter vindo de um arquivo) fica de fora, e isso não libera nenhuma alteração.
- **A situação das Horas** (`assistant-context.ts`): para cada projeto, até que dia está lançado, quais dias úteis do mês ainda faltam e as fontes ligadas.

Quando o modelo para sem fazer, o app dá **uma segunda volta** sozinho, obrigando uma ferramenta: se ele só anunciou ("vou buscar, aguarde"), se respondeu que não conseguiu sem ter chamado nada ("problema técnico") ou se chamou uma ferramenta com dados inválidos e desistiu. O texto da primeira tentativa sai da tela. Se repetir, a resposta fica com um aviso dizendo o que houve. Campos opcionais que o modelo manda como `null` são retirados antes da conferência, em vez de virar erro.

## Política de dados no OpenRouter

Toda chamada leva `provider: { data_collection: "deny" }` (`DATA_POLICY` em `assistant-service.ts`): fora os provedores que guardam ou treinam com o que é enviado. O `zdr: true` foi retirado porque o modelo padrão (Gemini 2.5 Flash Lite) não tem provedor com retenção zero e toda chamada era recusada. Não há opção na tela para desligar. Se o modelo escolhido não tiver provedor que atenda, a resposta é um erro pedindo para trocar o modelo, nunca um desvio para outro provedor.

### Guardrails da conta e o filtro de nomes

Os Guardrails do OpenRouter ficam na conta, não no app. O filtro de dados pessoais "Person name" e "Address" usa reconhecimento de nomes feito para inglês (Presidio, em beta) e, em português, troca palavras comuns por `[PERSON_NAME]` / `[ADDRESS]` ("dezembro", "entendo", nomes de cliente). O modelo deixa de ver o mês ou o projeto e pede de novo o que já foi dito. Quando uma resposta chega com essas marcas, o chat mostra um aviso explicando onde desligar (`guardrailMarks` em `shared/assistant.ts`). As credenciais continuam protegidas pela camada 2 do app, que roda antes de qualquer envio. Os filtros por formato (e-mail, telefone, cartão, chaves) podem ficar ligados.

O modelo padrão é `google/gemini-2.5-flash-lite` (barato e servido pelo Google). Dá para trocar em **Trocar modelo**.

## Chave do OpenRouter

- Vem **só do ambiente**: variável `OPENROUTER_API_KEY` ou arquivo `.env` (na pasta do projeto em desenvolvimento; em `%APPDATA%\\Dev Suite\\.env` no app instalado). O botão **Abrir .env** cria o arquivo vazio e abre no editor.
- `.env` está no `.gitignore`; `.env.example` é o modelo versionado.
- O assistente nunca lê `.env` (camada 1), a interface nunca recebe a chave (só "encontrada" e de onde veio) e ela não entra no instalador (`electron-builder` só empacota `out/`).
- `.claude/settings.json` e `.cursorignore` impedem o Claude Code e o Cursor de abrir o `.env` deste projeto.

## Como a cerca funciona (`src/main/services/assistant-sandbox.ts`)

| Garantia                     | Como                                                                                                                                                                                                |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Só caminhos relativos        | Absolutos, `..`, `C:`, `~`, UNC e `arquivo:fluxo` são recusados antes de tocar no disco.                                                                                                            |
| Sem fuga por atalho          | Depois de montar o caminho, o destino real (`realpath`) precisa estar dentro da biblioteca. As regras são conferidas de novo no nome real, o que também cobre nomes curtos do Windows (`DEVSUI~1`). |
| `.devsuite` intocável        | Lá ficam a configuração do backup e os dados do app.                                                                                                                                                |
| Pasta `HTTP` fechada         | As requisições do cliente HTTP não são lidas, listadas, buscadas nem alteradas pelo assistente. O mapa de acessos e os ambientes ficam em `.devsuite`, também fora do alcance.                      |
| "Nunca ler"                  | Padrões (`*`, `**`, `?`) que não são lidos, listados, buscados nem alterados. Ficam em `%APPDATA%`, fora do alcance do assistente.                                                                  |
| Pastas principais protegidas | Raiz, Notas, Codigo, Diagramas, XML e Horas não podem ser apagadas nem movidas.                                                                                                                     |
| Dá para desfazer             | Apagar manda para a lixeira; sobrescrever guarda a versão anterior em `.devsuite/assistente-versoes`.                                                                                               |
| Sem executáveis              | Não cria `.exe`, `.bat`, `.cmd`, `.ps1`, `.lnk` e parecidos.                                                                                                                                        |
| Limites                      | Lê até 256 KB por arquivo, grava até 512 KB, só texto.                                                                                                                                              |

Os arquivos de `Horas/` são somente leitura para as ferramentas de arquivo; lançamentos mudam pelas ferramentas `horas_*`, que usam o `HoursService` (as mesmas validações da tela) e marcam o item como "Assistente".

## Ferramentas do modelo

`listar_pasta`, `ler_arquivo`, `buscar_texto`, `criar_arquivo`, `editar_trecho`, `substituir_arquivo`, `criar_pasta`, `mover`, `apagar`, `horas_resumo`, `horas_adicionar`, `horas_editar`, `horas_excluir`.

Não existe ferramenta de rede, de terminal nem de execução de código.

## Testes

- `assistant-sandbox.test.ts`: cada garantia acima, incluindo 11 formas de tentar sair da pasta em todas as operações, atalhos para fora e atalhos internos para contornar regras.
- `assistant-sources.test.ts`: repositório somente leitura (toda escrita recusada, `.env` e `.git` nunca lidos), `git log` com argumentos conferidos e leitura das sessões do Claude Code.
- `redact.test.ts`: cada tipo de credencial é ocultado e texto comum não é alterado.
- `assistant-service.test.ts`: ponta a ponta com o SDK e o provider de verdade contra um servidor local que faz o papel do OpenRouter. Inclui o caso em que o "modelo" pede para ler, alterar e apagar um arquivo fora da pasta: tudo é recusado e nada muda lá fora.

## O que sai do computador

A pergunta, o histórico da conversa e o conteúdo dos arquivos que o modelo pedir para ler vão para o OpenRouter e para o provedor do modelo escolhido. Notas com senhas e chaves devem estar na lista "Nunca ler" (os padrões iniciais cobrem nomes com senha, acesso, token, key, secret, credencial, `.env` e `.pem`).

## Configuração

- Modelo: id do OpenRouter em **Trocar modelo**; precisa aceitar ferramentas (tools). Padrão: `google/gemini-2.5-flash-lite`.
- `OPENROUTER_ASSISTANT_MODEL` (no `.env` ou no ambiente): vence o modelo de Ajustes, que fica travado mostrando o valor.
- `OPENROUTER_SQL_MODEL`: modelo do agente SQL (padrão `anthropic/claude-sonnet-5.5`). Ver [SQL.md](SQL.md).
- `OPENROUTER_BASE_URL` (no `.env` ou no ambiente): aponta para um servidor compatível (usado nos testes).

## Levantar o que foi feito no mês

- Em **Ajustes do assistente → Lê também**, libere o repositório ou a pasta que reúne os repositórios (ex.: `Empresa\Repositories`). A pasta escolhida precisa ser um repositório git ou ter repositórios logo abaixo dela; uma pasta "da empresa", com arquivos soltos e os repositórios mais fundo, é recusada (`findGitRepos` em `git-repos.ts`).
- Em **Horas → Ajustes do projeto → Fontes do assistente**, marque quais dessas pastas são do projeto (`HoursProject.sources`).
- A ferramenta `horas_levantar_atividade` junta, por dia, os seus commits (filtrados pelo `user.email` do git de cada repositório) e os pedidos feitos ao Claude Code em sessões que rodaram dentro dessas pastas. O dia de cada pedido usa o fuso do computador. Uma chamada cobre o período inteiro, o que evita dezenas de chamadas soltas, que estouram o modelo barato.
- **Você no git** (Ajustes do assistente): e-mails ou nomes que identificam os seus commits (um trecho basta, ex.: `joao5142`). Sem nada ali, vale o `user.name` e o `user.email` do git de cada repositório, que muitas vezes não batem com os commits (ex.: commits com o e-mail `…@users.noreply.github.com`). O botão "Ver autores dos repositórios" lista quem commitou nos últimos 90 dias para escolher com um clique. O git é chamado uma vez por repositório, com todos os autores, e o filtro é feito no app (`isMine` em `git-repos.ts`). Quando não acha commits seus, o levantamento avisa quais autores apareceram.
- O levantamento devolve em `dias` só os dias com atividade que **ainda não têm lançamento** no projeto. Os que já têm voltam só como datas (`dias_ja_lancados`) e os dias úteis sem lançamento e sem atividade em `dias_uteis_sem_lancamento_nem_atividade`. Para rever dias já lançados, o modelo chama com `incluir_lancados`.
- Para gravar a proposta, o modelo usa `horas_adicionar_dias` (vários dias numa chamada). Dia que já tem lançamento e "dia sem atividade" ficam fora do cartão, e o modelo recebe a lista do que ficou de fora. Um segundo lançamento no mesmo dia continua possível com `horas_adicionar`.

## Chat

- Cada passo aparece ao começar (com indicador "rodando") e é atualizado quando termina; enquanto responde, os passos ficam abertos e há um contador de tempo com "Parar".
- Na última resposta: copiar, tentar de novo e editar a pergunta.
- Em erro: "Tentar de novo" e "Editar pergunta".
- Rolagem: abre na última mensagem, acompanha a resposta enquanto ela chega e para de acompanhar se você subir para ler (aparece "Acompanhar a resposta" / "Ir para o fim"). Mandar uma mensagem, trocar de conversa ou voltar ao Assistente leva ao fim.
- Datas: as instruções trazem a data de hoje por extenso e mandam resolver "este mês", "mês passado", "ontem" sem perguntar, dizendo o período usado.
