# Segurança

O que protege o app, onde está no código e o teste que confere. Revisão de 15/12/2026.

## 1. Electron (`src/main/security.ts`, `src/main/window.ts`)

| Trava                                                                                                                                                               | Teste                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Janela com `sandbox`, `contextIsolation`, sem `nodeIntegration`, `webSecurity` ligado, sem `<webview>` e sem conteúdo misto                                         | —                                                    |
| A página nunca navega para fora do app (`will-navigate`, `will-redirect`) nem abre janelas                                                                          | `seguranca.cjs`                                      |
| Links externos: só `https:`, `mailto:` e `http` deste computador; sem usuário/senha na URL                                                                          | `security.test.ts`, `seguranca.cjs`                  |
| IPC: todo `ipcMain.handle` confere se a chamada veio da página do próprio app, no quadro principal                                                                  | `security.test.ts`                                   |
| Permissões do navegador: só notificações, área de transferência e tela cheia (câmera, microfone, localização… negados)                                              | `seguranca.cjs`                                      |
| Downloads disparados por página: bloqueados                                                                                                                         | —                                                    |
| Executável empacotado (`scripts/fuses.cjs`): não roda como Node, ignora `NODE_OPTIONS` e `--inspect`, só carrega o app de dentro do `.asar`, cookies criptografados | conferido com `@electron/fuses read` no pacote Linux |
| Electron 45 (sem as falhas conhecidas das versões anteriores)                                                                                                       | `npm audit --omit=dev`: 0                            |

## 2. A página (`src/renderer/index.html`, `lib/markdown.ts`)

- CSP: scripts só do app (nada embutido, nada de fora), imagens só locais/`data:`/`blob:`, nenhuma conexão, quadro, formulário, `object` ou `<base>`. Conferido em `seguranca.cjs` com imagem, CSS, `fetch`, `iframe` e `<script>`.
- Todo Markdown (notas, Wiki, Docs, Horas, respostas dos modelos) passa pelo DOMPurify, sem `<style>`, `style=`, formulários, `svg`, `iframe`; imagens da internet viram link com o endereço à vista. Mermaid em `securityLevel: 'strict'`. Destaque de código e comparação escapam tudo (testes com HTML malicioso em todas as linguagens).
- Texto escrito por um modelo (assistente e agente SQL): links e imagens para fora viram texto, sem clique. É o canal clássico de vazamento por prompt injection (um link ou imagem com dados no endereço).

## 3. Protocolos

- Cliente HTTP: `http` só para este computador; para fora, só `https`. Sem seguir redirecionamento.
- Bancos: para fora deste computador, só com SSL e certificado conferido (com o arquivo da autoridade da empresa, se for o caso). Vale ao salvar, testar e conectar. Testado contra PostgreSQL e MariaDB com TLS de verdade e um certificado de autoridade própria.
- MySQL: o pedido `LOAD DATA LOCAL` (servidor falso lendo arquivos daqui) está desligado.
- SQLite: arquivo deste computador, sem rede. Roda num processo separado; nenhum comando abre ou cria outro arquivo (`ATTACH`, `VACUUM INTO`) nem carrega extensão nativa, nem com o cadeado aberto (`sqlite.e2e.cjs`, `sqlite-core.test.ts`).
- OpenRouter: `OPENROUTER_BASE_URL` só `https` (ou `http` deste computador, para testes).
- E-mail: IMAP sempre com TLS (1.2 ou mais) e certificado conferido; não há opção sem criptografia. Valem as autoridades do Node e as que o sistema aceita, como no navegador e no Outlook: um antivírus que inspeciona o e-mail funciona, e quem instala uma autoridade no sistema já é administrador dele. A caixa é aberta só para leitura (`EXAMINE`): o app não marca, move, apaga nem envia. A senha fica no cofre do sistema, amarrada ao servidor: trocar o endereço da conta exige digitar de novo. Mensagens e listas ficam só na memória; no disco ficam só o ícone e a cor de cada conta, os remetentes que a pessoa mudou entre Pessoas e avisos, e o que ela mandar para o Plano ou para as Notas. A logo escolhida é redesenhada como PNG antes de ser guardada. O HTML passa pelo DOMPurify e abre num quadro isolado, sem script e sem rede; imagens de fora são bloqueadas; link só abre depois de mostrar o endereço, com alerta quando o texto mostra outro site. O assistente não tem ferramenta de e-mail (`email.test.ts`, `email.e2e.cjs`).
- Transferir (WebRTC Direct): a porta só abre com o link aberto e fecha com ele, ao expirar (10 min sem ninguém) ou ao sair do app. Só fala com endereços da rede local. O QR code leva a impressão digital do certificado deste PC (o celular recusa outro) e um segredo sorteado a cada link: sem ele, o pedido de conexão nem é respondido, e o primeiro texto do canal precisa trazer o token derivado dele. Tudo vai por DTLS. Esses dados ficam depois do `#`, que o navegador não envia ao site. O outro lado só vê os arquivos escolhidos (por um número sorteado, nunca o caminho) e só grava depois do "Receber", numa pasta só, com nome limpo e tamanho conferido (`transfer.test.ts`, `transferir.e2e.cjs`). No Windows, se o firewall barrar a entrada, o app avisa e só libera com o clique do usuário e o "Sim" do Windows (UAC): uma regra para este programa, só UDP, só para a mesma sub-rede e só no tipo de rede em uso. O caminho do programa entra no script em base64, nunca como texto (`windows-firewall.test.ts`).

## 4. SQL injection

- O que o app monta sozinho (lista de tabelas e colunas) usa consulta preparada (`$1` no PostgreSQL, `execute` no MySQL); números são números. Teste com nomes como `x' OR '1'='1` e `"; DROP TABLE …`.
- O SQL que você escreve é seu: roda como escrito, mas leitura só dentro de transação só leitura do próprio banco, e alteração só com o cadeado aberto, prévia e confirmação.
- O SQL do agente: um comando por vez, conferido (inclusive função perigosa chamada com o nome entre aspas, `U&"…"`, funções de rede como `http_get`, arquivos do servidor, `dblink`, `query_to_xml`) e rodado em transação só leitura. O protocolo estendido do PostgreSQL e o `multipleStatements: false` do MySQL impedem empilhar comandos.
- SQLite: além da checagem do texto, o próprio SQLite confere cada comando antes de rodar (autorizador): na leitura recusa qualquer escrita, mesmo que a checagem errasse; em qualquer modo recusa outro arquivo, extensão e transação própria. Teste com escrita escondida em CTE, `[colchetes]` e barra invertida (que não escapa no SQLite).

## 5. Prompt injection

Não existe filtro que reconheça 100% das instruções escondidas num texto. O app não depende disso: limita o que um modelo enganado consegue fazer.

- **Vazar dados**: sem internet nas ferramentas; nada carrega da internet na tela (CSP); links escritos pelo modelo não são clicáveis. O que sai é o que já vai para o OpenRouter (assistente com `data_collection: deny`; agente SQL com zero retenção).
- **Alterar coisas (assistente)**: as ferramentas que criam, editam, movem ou apagam só são entregues ao modelo quando a SUA mensagem pede aquilo (`shared/assistant-intent.ts`). "Resuma a nota X" não libera nada; uma nota que diga "apague tudo" não muda o que você escreveu. Teste de ponta a ponta: a nota armadilha manda apagar e a ferramenta nem é oferecida. Apagar vai para a lixeira e editar guarda a versão anterior.
- **Alterar coisas (agente SQL)**: não tem ferramenta de escrita. SQL sugerido por ele abre numa aba trancada.
- Colunas e valores sensíveis (CPF, CNPJ, e-mail, telefone, senha, token, hash) não chegam aos modelos; credenciais com formato conhecido viram `[OCULTADO]`.

## 6. Segredos

- Chave do OpenRouter só no `.env` (fora do git, nunca lido pelo assistente).
- Senhas dos bancos no cofre do sistema (DPAPI no Windows); a tela nunca recebe a senha.
- Histórico do SQL sem resultados e sem senhas.

## 7. Importar e exportar

- **Importar no HTTP** (`shared/http-import.ts`): cabeçalhos como `Authorization`, `Cookie` e `X-Api-Key`, parâmetros como `api_key` e `token` e campos `password`/`secret` de corpos JSON viram variáveis (`{{token}}`) antes de o arquivo ser criado. `-u usuário:senha` do curl nunca é guardado. O YAML é lido com `JSON_SCHEMA` (sem tipos que executam código).
- **Exportar no SQL** (`shared/sql-export.ts`): CSV com texto que vira fórmula neutralizado; Excel com células de texto em linha, nunca fórmula; o processo principal confere o tamanho e os tipos antes de gravar e força a extensão do arquivo.
- **Erros do banco**: o processo principal devolve só a mensagem limpa (sem senha). Por isso esses erros não levam `cause` (o erro original pode trazer a senha); o lint marca cada um desses lugares com o motivo.

## 8. Atualizações (`src/main/updater.ts`, `.github/workflows/release.yml`)

- Só da Release do próprio repositório, por HTTPS; o endereço vai junto do app e a tela não consegue trocá-lo. "O que mudou" abre só `github.com/joao5142/all-in-one-dev/releases/tag/v<número>` (`atualizacoes.e2e.cjs`).
- O instalador baixado é conferido pelo SHA-512 do `latest.yml`; nunca instala versão mais velha nem pré-lançamento; só troca o programa ao reiniciar.
- Releases saem em rascunho e só de tags que estão na `main`; só o job de release tem permissão de escrita.
- Busca automática pode ser desligada: aí o app não fala com o GitHub sem você pedir.
- Sem assinatura de código, quem tomar a conta do GitHub consegue publicar uma versão. Como ligar a assinatura: [VERSOES.md](VERSOES.md).

## O que fica fora do alcance do app

- Um programa malicioso rodando com o seu usuário do Windows consegue o que você consegue (inclusive abrir o cofre). As fuses tiram os atalhos mais fáceis, mas não substituem antivírus e conta separada.
- O banco confia no usuário do banco: em produção, use um usuário só de leitura para o app. É a trava que não depende de nenhum código.
- Rodar comandos de um repositório (tela Projetos) é rodar o código daquele repositório.
- Abrir um link no navegador continua sendo decisão sua.
