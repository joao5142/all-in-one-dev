# Migração dos apps antigos (14/12/2026)

Origem lida sem alterar nada; destino `D:\Documents\Dev Suite`, com cópia idêntica em `E:\DOCUMENTOS BACKUP\Dev Vision`.

| Origem                                                  | Trazido                                             | Destino                                                             |
| ------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------- |
| DevNotes (`%APPDATA%\devnotes`)                         | 38 notas em 5 pastas, com tags e datas de alteração | `Notas/<pasta>/<título>.md \| .txt \| .sql`                         |
| DevNotes, listas de tarefas                             | 25 itens de 4 listas (marcados continuam feitos)    | Foco › Tarefas, com a lista como tag (`#estudos`, `#metas cursos`…) |
| DevNotes, exportações antigas (`D:\Documents\DevNotes`) | 3 notas que não existiam mais no app                | `Notas/Exportadas do DevNotes/`                                     |
| Dev Work Focus (`D:\Documents\Dev Work App`)            | 31 snippets, 2 embutidos ocultos, 2 árvores         | `.devsuite/snippets.json`, `.devsuite/forest.json`                  |
| SqlDraw (`%APPDATA%\sqldraw`)                           | 1 diagrama: 6 tabelas, 5 relações, 3 grupos         | `Diagramas/Cooperados (SqlDraw).sqldraw.json`                       |
| Visualizador de JSON (`history.json`)                   | 4 itens, formatados                                 | `Codigo/Histórico/` (tag `portal-novo` virou subpasta)              |
| XML TISS                                                | nada salvo                                          | `XML/Regras/` criada vazia                                          |

Ficaram de fora:

- 3 notas vazias do DevNotes: "(sem título)", "Import banco local", "Pontos futuros".
- Exportações antigas iguais a notas já migradas (JOGO.txt, PULL_REQUEST_REWIEW.txt) e uma vazia (nota.txt).
- "Fixar" do DevNotes (2 notas fixadas: "Pontos criticos legado" e "SQL MIGRAÇÃO MICROSERVIÇO") — o app novo não tem esse recurso.
- A tag `sql migração` da nota de código `.sql` (arquivos de código não guardam tags).
- As 51 etapas de desfazer do SqlDraw.
