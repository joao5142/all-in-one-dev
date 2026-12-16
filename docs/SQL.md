# SQL

Cliente MySQL/MariaDB, PostgreSQL e SQLite com um agente que só lê. Fase 1.

## Conexões

- Ficam em `sql-connections.json` na pasta de dados do app (`%APPDATA%\\Dev Suite\\data`), **sem senha**.
- A senha vai para `sql-secrets.json` cifrada pelo `safeStorage` do Electron (DPAPI no Windows: só o seu usuário do Windows decifra). Se o sistema não tem cofre (Linux com `basic_text`), a senha fica só na memória até fechar o app, e a tela avisa.
- A tela manda a senha só ao salvar ou testar; recebe de volta apenas `hasPassword`.
- Colar `mysql://…` ou `postgres://…` preenche o formulário.
- SSL: para qualquer banco fora deste computador, SSL com certificado conferido é obrigatório (o formulário trava as duas opções e o processo principal recusa salvar, testar ou conectar sem elas). Se a empresa usa uma autoridade própria, aponte o arquivo `.pem` em "Certificado da empresa". Sem SSL, só `localhost`/`127.0.0.1`.
- MySQL: `LOAD DATA LOCAL` desligado no cliente (um servidor falso não lê arquivos deste computador).

## SQLite

Um arquivo `.sqlite`, `.sqlite3` ou `.db` deste computador, escolhido em **Nova conexão → SQLite → Escolher…**. Não há host, usuário, senha nem SSL: nada passa pela rede.

- Usa o `node:sqlite` que vem no Electron (sem módulo nativo para compilar).
- Roda num **processo separado** (`utilityProcess`, `src/main/sqlite-process.ts`). Uma consulta pesada não trava o app, e estourar o tempo ou **Cancelar** encerra o processo: é o único jeito de parar uma consulta que está dentro do SQLite. Fechar o app com uma consulta sem fim rodando fecha na hora.
- Antes de abrir, o app confere o caminho completo, a extensão e o cabeçalho `SQLite format 3` do arquivo. Arquivo que não existe não é criado.
- As travas ficam no próprio SQLite, pelo **autorizador** (`sqlite3_set_authorizer`), que confere cada tabela, coluna e função antes de o comando rodar (`main/services/sql/sqlite-core.ts`):
  - leitura (cadeado fechado, agente): só `SELECT`, leitura de colunas, funções comuns e os `PRAGMA` de schema (`pragma_table_info`…), dentro de `BEGIN` + `PRAGMA query_only` desfeitos no fim;
  - alteração (cadeado aberto): tudo, menos o que está na lista abaixo.
- **Nunca roda, nem com o cadeado aberto:** `ATTACH`/`DETACH` e `VACUUM INTO` (abrem ou criam outro arquivo no disco), `load_extension` (extensão nativa, também desligada na abertura), `fts3_tokenizer`, `readfile`/`writefile`, `BEGIN`/`COMMIT`/`SAVEPOINT` (as transações são do app: cadeado e prévia) e `PRAGMA` que mexem no motor (`writable_schema`, `query_only`, `trusted_schema`, diretórios temporários…). O app recusa antes de enviar (`sqliteForbidden`) e o autorizador recusa de novo.
- Abertura em modo defensivo (`SQLITE_DBCONFIG_DEFENSIVE`), limite de arquivos anexados = 0 e chaves estrangeiras ligadas.
- Prévia: no SQLite quase tudo, inclusive `CREATE`/`ALTER`/`DROP`, volta atrás na transação. Só `VACUUM` e `PRAGMA` rodam direto, com confirmação.

## Travas ao rodar (`main/ipc/register-sql.ts`)

1. `checkSql` (`shared/sql.ts`, com testes) separa os comandos e diz se algum altera dados. Entende strings, comentários, `$tag$` do PostgreSQL, comentários executáveis `/*! */` do MySQL, `SELECT … INTO`, `FOR UPDATE`, `SET` e funções perigosas (`pg_read_file`, `lo_import`…).
2. Aba com cadeado fechado: alteração é recusada antes de chegar ao banco.
3. O cadeado volta a fechar sozinho nas conexões "abas novas só leitura": ao abrir o app, depois de 10 minutos sem uso da aba e, em produção, logo depois de cada alteração confirmada.
4. Produção pede para digitar "produção" antes de rodar uma alteração.
5. **Prévia** (padrão em tudo, menos local): a alteração roda numa transação que fica aberta numa sessão só dela. A tela mostra quantas linhas mudariam (com aviso para UPDATE/DELETE sem WHERE) e você escolhe **Confirmar** ou **Desfazer**. Sem decisão, desfaz sozinha: 1 min em produção, 2 em homologação, 3 em dev. Fechar a aba ou o app também desfaz. Enquanto isso as linhas ficam travadas no banco.
6. O que não dá para desfazer numa transação (no MySQL, qualquer mudança de estrutura: CREATE, ALTER, DROP, TRUNCATE…; no PostgreSQL, VACUUM, CREATE INDEX CONCURRENTLY e poucos outros) pede confirmação dizendo isso, e roda direto.
7. Leitura roda numa transação `READ ONLY` do próprio banco (MySQL e PostgreSQL), então mesmo um erro do leitor não altera nada. PostgreSQL usa o protocolo estendido (um comando por chamada) e cursor para buscar só o limite; MySQL usa `sql_select_limit`.
8. Limites: 1.000 linhas e 2 minutos para você; 500 linhas e 15 s para o agente. O tempo vale também no servidor (`statement_timeout` no PostgreSQL, `MAX_EXECUTION_TIME` no MySQL 8, `max_statement_time` no MariaDB).
9. **Cancelar** (ou estourar o tempo) pede ao servidor, por outra conexão, que pare o comando (`KILL QUERY` / `pg_cancel_backend`) e só então fecha a sessão. Sem isso o banco podia continuar rodando a consulta.
10. SQLite: os mesmos limites; o tempo é contado no app e, se passar, o processo do SQLite é encerrado.
11. Sessões fecham sozinhas depois de 10 min paradas, ao editar ou apagar a conexão e ao fechar o app (que espera até 3 s para desfazer as prévias abertas).

## Agente SQL (`main/services/sql/sql-agent.ts`)

- Separado do assistente pessoal: outra conversa, outras ferramentas, só a conexão aberta. A conversa fica só na memória.
- Ferramentas: `sql_tabelas`, `sql_descrever_tabela`, `sql_consultar` (um SELECT por vez, conferido e rodado em transação só leitura), `sql_plano` (EXPLAIN dentro de transação só leitura) e `fora_do_alcance`. **Não existe ferramenta de escrita.**
- Acesso por conexão: Nada, Só o schema ou Ler dados. Produção nasce com "Só o schema".
- Colunas cujo nome casa com as máscaras (`*cpf*`, `*email*`, `*senha*`, `*token*`…) chegam como `•••`. Além disso, em qualquer coluna, e-mails, CPFs e CNPJs (formatados, ou só números com dígitos verificadores certos, para não pegar ids) e telefones formatados viram `•••` (`maskSensitiveValues`). Host, usuário e senha nunca vão no prompt; o texto passa ainda pelo `redactDeep` (credenciais no meio de dados viram `[OCULTADO]`).
- Modelo: `anthropic/claude-sonnet-5.5`, ou `OPENROUTER_SQL_MODEL` no `.env`. Toda chamada vai com `provider: { data_collection: 'deny', zdr: true }`: só provedores com zero data retention atendem; se nenhum atender, a resposta é um erro, não um provedor qualquer.

## Histórico local (`main/services/sql/sql-history.ts`)

Botão **Histórico** na tela SQL. Guarda, só neste computador (`sql-history.jsonl` na pasta de dados do app), as 5.000 ações mais recentes, **sem os resultados**:

- leituras e alterações suas, com linhas, tempo e situação (ok, erro, recusada pelo cadeado, cancelada, prévia confirmada, desfeita ou que expirou);
- mudanças de estrutura;
- perguntas ao agente e cada passo dele (o SQL que rodou);
- conexão criada, editada (o que mudou, nunca a senha) ou apagada, e cadeado aberto ou fechado (por você ou sozinho).

Senhas que aparecem no próprio SQL (`IDENTIFIED BY '…'`, `PASSWORD '…'`) e credenciais com formato conhecido saem como `•••` antes de gravar. Filtros: tudo, só alterações, agente, produção, conexões e cadeado, busca por texto; "Abrir no editor" reabre o SQL numa aba nova.

## Testes

- `shared/sql.test.ts`: leitor e classificação.
- `sql-history.test.ts`: gravar, corrigir situação, filtros, nada de senha no arquivo.
- `sql-driver.test.ts` (prévia com confirmar/desfazer, cancelar no servidor) e `sql-agent.test.ts`: contra bancos de verdade quando `AIO_TEST_PG` e `AIO_TEST_MYSQL` estão definidos (ex.: `postgres://postgres:senha@127.0.0.1:5432/micro`); sem eles, pulam.

## Consultas salvas, exportar, diagrama e comparação

- **Consultas salvas** (`features/sql/sql-saved.ts`): arquivos `.sql` na área `SQL` da biblioteca, em `SQL/<projeto>/<nome>.sql`. Abrir uma consulta escolhe a conexão do mesmo projeto e abre **trancada**.
- **Exportar** (`shared/sql-export.ts` e `IPC.sqlExport`): o processo principal confere o resultado (tipos das células, até 2 milhões de células), pergunta onde salvar e grava sempre com a extensão do formato. No CSV, texto que começa com `=`, `+`, `-` ou `@` ganha um apóstrofo (injeção de CSV); no Excel as células são texto em linha, nunca fórmula.
- **Retrato do schema** (`IPC.sqlSchema`, `sql-schema-snapshot.ts`): tabelas, colunas e índices, até 400 tabelas. Vira DBML para a ferramenta Diagramas (`schemaToDbml`) e é a base da comparação (`diffSchemas`), que compara colunas por nome, tipo, obrigatoriedade e chave, e índices pelas colunas (o nome do índice pode mudar entre ambientes).
- **Plano** (aba do resultado): `EXPLAIN` (ou `EXPLAIN QUERY PLAN` no SQLite) da última consulta de leitura, sempre com o cadeado fechado. Nunca `ANALYZE`, que executaria a consulta.

## Agente propondo alterações (fase 2)

Com o acesso **Propor alterações** na conexão, o agente ganha a ferramenta `sql_propor_alteracao`. Ela **não executa nada**: só confere o comando (`proposeWrite`) e o devolve para a tela.

- Um comando por vez, que de fato altera; recusa leitura, mais de um comando, comentário executável do MySQL, escape Unicode e, no SQLite, tudo que `sqliteForbidden` recusa.
- A tela mostra o cartão "Alteração proposta · não foi executada". "Revisar e rodar com prévia" abre uma aba nova, abre o cadeado (fica no histórico como "cadeado aberto para alteração proposta pelo agente") e roda pelo mesmo caminho de sempre: prévia numa transação, confirmar ou desfazer, e em produção é preciso digitar "produção".
- Se a conexão não tem prévia ligada, o botão só abre o SQL no editor, trancado.

## Próximas fases

- Fase 2: o agente propõe alterações e você aprova uma a uma, usando a mesma prévia (nunca em produção sem destravar).
- Fase 3: túnel SSH, SQLite e SQL Server, diagrama ER, edição na grade, importar do Beekeeper.
