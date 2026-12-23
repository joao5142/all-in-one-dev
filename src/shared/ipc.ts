/**
 * Contrato entre o processo principal e a interface.
 *
 * - `IPC` lista os nomes dos canais (um só lugar para mudar).
 * - `DevSuiteApi` é o que a interface enxerga em `window.api`.
 *
 * O preload implementa `DevSuiteApi` e o main registra um handler para cada
 * canal; o TypeScript acusa quando um dos lados fica para trás.
 */
import type { ExportFormat } from './sql-export'
import type { SchemaSnapshot } from './sql-schema'
import type { HttpSendInput, HttpSendResult } from './http'
import type {
  SchemaColumn,
  SchemaTable,
  SqlAgentStatus,
  SqlConnection,
  SqlConnectionInput,
  SqlEnv,
  SqlHistoryEntry,
  SqlResult,
} from './sql'
import type {
  ApplyResult,
  AssistantEvent,
  AssistantSettings,
  AssistantStatus,
  ChatTurn,
  GitAuthor,
} from './assistant'
import type {
  EntryInput,
  HoursBranding,
  HoursConfig,
  HoursEntry,
  HoursProject,
  McpInfo,
  MonthInfo,
  ProjectInput,
} from './hours'
import type { EmailAccount, EmailAccountInput, EmailList, EmailMessage, EmailPast, EmailServerGuess } from './email' // prettier-ignore
import type { TransferState } from './transfer'
import type {
  HoursUpdateDraft,
  HoursUpdateSaveItem,
  HoursUpdateSaved,
  HoursUpdateWritten,
} from './hours-update'
import type { DocPdfInput, LegacyImportResult } from './docs'
import type { CustomCommand, ProjectsConfig, RepoStatus, RunEvent, RunInfo } from './projects'
import type { Proposal, ProposalsFile } from './proposals'
import type { LibraryArea, LibraryEntry, LibraryNode, OpenedFile } from './library'
import type { UpdateInfo } from './updates'

export const IPC = {
  libraryInfo: 'library:info',
  libraryChooseRoot: 'library:choose-root',
  libraryConfirmRoot: 'library:confirm-root',
  libraryTree: 'library:tree',
  libraryScan: 'library:scan',
  libraryRead: 'library:read',
  libraryWrite: 'library:write',
  libraryCreate: 'library:create',
  libraryRename: 'library:rename',
  libraryMove: 'library:move',
  libraryTrash: 'library:trash',
  libraryReveal: 'library:reveal',
  libraryImport: 'library:import',
  libraryAsset: 'library:asset',
  librarySaveAsset: 'library:save-asset',
  libraryChanged: 'library:changed',

  backupChoose: 'backup:choose',
  backupRun: 'backup:run',
  backupDisable: 'backup:disable',

  hoursConfig: 'hours:config',
  hoursSaveBranding: 'hours:save-branding',
  hoursSaveProject: 'hours:save-project',
  hoursRemoveProject: 'hours:remove-project',
  hoursMonths: 'hours:months',
  hoursMonth: 'hours:month',
  hoursAddEntry: 'hours:add-entry',
  hoursUpdateEntry: 'hours:update-entry',
  hoursRemoveEntry: 'hours:remove-entry',
  hoursExportPdf: 'hours:export-pdf',
  hoursReportReady: 'hours:report-ready',
  hoursMcpInfo: 'hours:mcp-info',
  hoursReveal: 'hours:reveal',
  hoursUpdateDraft: 'hours:update-draft',
  hoursUpdateWrite: 'hours:update-write',
  hoursUpdateSave: 'hours:update-save',
  hoursChanged: 'hours:changed',

  assistantStatus: 'assistant:status',
  assistantSaveSettings: 'assistant:save-settings',
  assistantAddReadFolder: 'assistant:add-read-folder',
  assistantRemoveReadFolder: 'assistant:remove-read-folder',
  assistantOpenEnv: 'assistant:open-env',
  assistantSend: 'assistant:send',
  assistantStop: 'assistant:stop',
  assistantGitAuthors: 'assistant:git-authors',
  assistantEvent: 'assistant:event',
  assistantApply: 'assistant:apply',
  assistantUndo: 'assistant:undo',
  assistantDiscard: 'assistant:discard',

  docsExportPdf: 'docs:export-pdf',
  docsImportLegacy: 'docs:import-legacy',
  emailAccounts: 'email:accounts',
  emailGuess: 'email:guess',
  emailTest: 'email:test',
  emailSave: 'email:save',
  emailRemove: 'email:remove',
  emailList: 'email:list',
  emailRead: 'email:read',
  emailHistory: 'email:history',
  emailSaveAttachment: 'email:save-attachment',
  emailAppPasswords: 'email:app-passwords',
  transferState: 'transfer:state',
  transferStart: 'transfer:start',
  transferStop: 'transfer:stop',
  transferFirewall: 'transfer:firewall',
  transferAllow: 'transfer:allow',
  transferPick: 'transfer:pick',
  transferDrop: 'transfer:drop',
  transferRemove: 'transfer:remove',
  transferAnswer: 'transfer:answer',
  transferClear: 'transfer:clear',
  transferCopy: 'transfer:copy',
  transferFolder: 'transfer:folder',
  transferEvent: 'transfer:event',

  sqlList: 'sql:list',
  sqlSave: 'sql:save',
  sqlRemove: 'sql:remove',
  sqlTest: 'sql:test',
  sqlDatabases: 'sql:databases',
  sqlTables: 'sql:tables',
  sqlColumns: 'sql:columns',
  sqlRun: 'sql:run',
  sqlCancel: 'sql:cancel',
  sqlAgentStatus: 'sql:agent-status',
  sqlAgentSend: 'sql:agent-send',
  sqlAgentStop: 'sql:agent-stop',
  sqlAgentEvent: 'sql:agent-event',
  sqlFinish: 'sql:finish',
  sqlPendingEnded: 'sql:pending-ended',
  sqlHistory: 'sql:history',
  sqlHistoryClear: 'sql:history-clear',
  sqlHistoryLog: 'sql:history-log',
  sqlPickCa: 'sql:pick-ca',
  sqlPickSqlite: 'sql:pick-sqlite',
  sqlSchema: 'sql:schema',
  sqlExport: 'sql:export',
  httpSend: 'http:send',
  httpSecretNames: 'http:secret-names',
  projectsConfig: 'projects:config',
  projectsAddFolder: 'projects:add-folder',
  projectsRemoveFolder: 'projects:remove-folder',
  projectsRenameGroup: 'projects:rename-group',
  projectsSaveCommands: 'projects:save-commands',
  projectsScan: 'projects:scan',
  projectsLooseFiles: 'projects:loose-files',
  projectsRuns: 'projects:runs',
  projectsRun: 'projects:run',
  projectsStop: 'projects:stop',
  projectsDismiss: 'projects:dismiss',
  projectsOpenEditor: 'projects:open-editor',
  projectsOpenTerminal: 'projects:open-terminal',
  projectsReveal: 'projects:reveal',
  projectsOpenUrl: 'projects:open-url',
  projectsRunEvent: 'projects:run-event',

  proposalsLoad: 'proposals:load',
  proposalsSave: 'proposals:save',
  proposalsExportPdf: 'proposals:export-pdf',
  proposalsArchivePdf: 'proposals:archive-pdf',
  proposalsReveal: 'proposals:reveal',
  proposalsChanged: 'proposals:changed',

  filesOpen: 'files:open',
  filesOpenFolder: 'files:open-folder',
  filesSaveAs: 'files:save-as',

  kvGet: 'kv:get',
  kvSet: 'kv:set',

  windowSetFullScreen: 'window:set-fullscreen',
  windowSetTheme: 'window:set-theme',
  windowSetZoom: 'window:set-zoom',
  windowSetIcon: 'window:set-icon',
  appVersion: 'app:version',
  appCommand: 'app:command',

  updatesInfo: 'updates:info',
  updatesCheck: 'updates:check',
  updatesInstall: 'updates:install',
  updatesSetAuto: 'updates:set-auto',
  updatesOpenNotes: 'updates:open-notes',
  updatesChanged: 'updates:changed',
} as const

export interface BackupStatus {
  /** Pasta de backup, ou null se desligado. */
  dir: string | null
  /** Último backup (ms) e resultado. */
  lastAt: number | null
  lastCopied: number
  lastError: string | null
}

export interface LibraryInfo {
  root: string
  /** Falso na primeira execução, antes de o usuário escolher a pasta. */
  configured: boolean
  areas: Record<LibraryArea, string>
  backup: BackupStatus
}

export interface FileFilter {
  name: string
  extensions: string[]
}

/** Comandos que o main manda para a interface (menu, bandeja, atalho global). */
export type AppCommand =
  | { type: 'navigate'; tool: string }
  | { type: 'quick-focus'; minutes: number }
  | { type: 'command-palette' }
  | { type: 'text-size'; step: -1 | 0 | 1 }

export interface DevSuiteApi {
  library: {
    info(): Promise<LibraryInfo>
    /** Abre o seletor de pasta e muda a raiz da biblioteca. `null` se cancelado. */
    chooseRoot(): Promise<LibraryInfo | null>
    /** Primeira execução: aceita a pasta padrão como biblioteca. */
    confirmRoot(): Promise<LibraryInfo>
    tree(area: LibraryArea): Promise<LibraryNode>
    /** Lê o resumo dos arquivos de texto da área (para listas e busca). */
    scan(area: LibraryArea, extensions?: string[]): Promise<LibraryEntry[]>
    read(area: LibraryArea, path: string): Promise<string>
    write(area: LibraryArea, path: string, content: string): Promise<void>
    /** Cria arquivo ou pasta dentro de `parent`, com nome único. Devolve o caminho criado. */
    create(
      area: LibraryArea,
      parent: string,
      name: string,
      kind: 'file' | 'folder',
      content?: string,
    ): Promise<string>
    rename(area: LibraryArea, path: string, newName: string): Promise<string>
    /** Move para dentro da pasta `targetFolder`. Devolve o novo caminho. */
    move(area: LibraryArea, path: string, targetFolder: string): Promise<string>
    /** Manda para a lixeira do sistema (dá para recuperar). */
    trash(area: LibraryArea, path: string): Promise<void>
    reveal(area: LibraryArea, path: string): Promise<void>
    /** Copia arquivos escolhidos pelo usuário para dentro de `targetFolder`. */
    importFiles(area: LibraryArea, targetFolder: string, filters?: FileFilter[]): Promise<string[]>
    /** Imagem da biblioteca como data URL (para mostrar dentro de uma nota). Até 15 MB. */
    asset(area: LibraryArea, path: string): Promise<string>
    /** Grava uma imagem (colada, arrastada) em `folder`, com nome único. Devolve o caminho criado. */
    saveAsset(area: LibraryArea, folder: string, name: string, data: Uint8Array): Promise<string>
    onChanged(listener: (area: LibraryArea) => void): () => void
  }
  backup: {
    /** Escolhe a pasta de backup e já faz o primeiro. `null` se cancelado. */
    choose(): Promise<BackupStatus | null>
    run(): Promise<BackupStatus>
    disable(): Promise<BackupStatus>
  }
  hours: {
    config(): Promise<HoursConfig>
    saveBranding(input: Partial<HoursBranding>): Promise<HoursBranding>
    /** Cria (sem `id`) ou altera um projeto. */
    saveProject(input: ProjectInput): Promise<HoursProject>
    /** Tira o projeto da lista; os arquivos de lançamentos ficam na pasta. */
    removeProject(projectId: string): Promise<void>
    /** Meses com lançamentos, do mais novo para o mais antigo. */
    months(projectId: string): Promise<MonthInfo[]>
    month(projectId: string, month: string): Promise<HoursEntry[]>
    addEntry(projectId: string, input: EntryInput): Promise<HoursEntry>
    /** Altera só os campos enviados. */
    updateEntry(projectId: string, entryId: string, input: EntryInput): Promise<HoursEntry>
    removeEntry(projectId: string, entryId: string): Promise<void>
    /** Gera o PDF do mês e pergunta onde salvar. Devolve o caminho ou `null` se cancelado. */
    exportPdf(projectId: string, month: string): Promise<string | null>
    /** Só a janela (oculta) do relatório chama: avisa que a página está pronta para virar PDF. */
    reportReady(error?: string): void
    mcpInfo(): Promise<McpInfo>
    /** Abre a pasta das Horas (ou a do projeto) no gerenciador de arquivos. */
    reveal(projectId?: string): Promise<void>
    /** Atualizar horas: levanta os dias desde o último lançamento (só lê). */
    updateDraft(projectId: string): Promise<HoursUpdateDraft>
    /** O assistente escreve títulos e descrições do levantamento (sem ferramentas). */
    updateWrite(token: string): Promise<HoursUpdateWritten>
    /** Grava os dias revisados pelo usuário. */
    updateSave(token: string, items: HoursUpdateSaveItem[]): Promise<HoursUpdateSaved>
    /** Dispara quando os arquivos mudam por fora (Claude via MCP, edição manual). */
    onChanged(listener: () => void): () => void
  }
  assistant: {
    status(): Promise<AssistantStatus>
    /** Muda modelo, lista "Nunca ler" e o liga/desliga do Claude Code. */
    saveSettings(
      input: Partial<Pick<AssistantSettings, 'model' | 'deny' | 'claudeCode'>>,
    ): Promise<AssistantStatus>
    /** Abre o seletor de pasta e autoriza um repositório como SOMENTE LEITURA. `null` se cancelado. */
    addReadFolder(): Promise<AssistantStatus | null>
    removeReadFolder(name: string): Promise<AssistantStatus>
    /** Autores dos últimos 90 dias nos repositórios liberados, para escolher "Você no git". */
    gitAuthors(): Promise<GitAuthor[]>
    /** Abre o arquivo .env (onde fica OPENROUTER_API_KEY) no editor do sistema. A chave nunca passa pela interface. */
    openEnvFile(): Promise<string>
    /** Começa uma resposta; texto e ações chegam por `onEvent`. */
    send(chatId: string, turns: ChatTurn[]): Promise<void>
    stop(chatId: string): Promise<void>
    onEvent(listener: (payload: { chatId: string; event: AssistantEvent }) => void): () => void
    /** Aplica uma alteração proposta (o clique no botão do cartão). */
    apply(proposalId: string): Promise<ApplyResult>
    /** Desfaz uma alteração aplicada; devolve uma frase do que voltou. */
    undo(proposalId: string): Promise<string>
    /** Descarta uma proposta (Cancelar). */
    discard(proposalId: string): Promise<void>
  }
  docs: {
    /** Gera o PDF do documento e pergunta onde salvar. Devolve o caminho ou `null` se cancelado. */
    exportPdf(input: DocPdfInput): Promise<string | null>
    /**
     * Copia os documentos do app Tech Lead Docs para `Docs/`. Pergunta a pasta de origem,
     * só lê dela, e pula o que já foi importado. `null` se cancelado.
     */
    importLegacy(): Promise<LegacyImportResult | null>
  }
  /** E-mail por IMAP, só leitura. */
  email: {
    accounts(): Promise<EmailAccount[]>
    /** Descobre o servidor pelo endereço. `null` se não der. */
    guess(email: string): Promise<EmailServerGuess | null>
    /** Conecta sem guardar nada; devolve o total de mensagens. */
    test(input: EmailAccountInput): Promise<number>
    save(input: EmailAccountInput): Promise<{ account: EmailAccount; secure: boolean }>
    remove(id: string): Promise<void>
    /** As mais novas de cada conta (`limit` por conta). */
    list(options: { limit?: number; search?: string }): Promise<EmailList>
    read(accountId: string, uid: number): Promise<EmailMessage>
    /** As últimas mensagens deste endereço na caixa de entrada, da mais nova para a mais antiga. */
    history(accountId: string, address: string): Promise<EmailPast[]>
    /** Pergunta onde salvar. Devolve o caminho, ou `null` se cancelado. */
    saveAttachment(accountId: string, uid: number, index: number): Promise<string | null>
    /** Abre a página de senhas de app do Google no navegador. */
    openAppPasswords(): Promise<void>
  }
  /** Transferir arquivos pela rede local (WebRTC Direct). */
  transfer: {
    state(): Promise<TransferState>
    start(): Promise<void>
    stop(): Promise<void>
    /** Confere de novo se o Firewall do Windows deixa o celular chegar. */
    checkFirewall(): Promise<void>
    /** Libera no Firewall do Windows (ele pergunta antes). */
    allowFirewall(): Promise<void>
    /** Abre a janela de escolher arquivos. */
    pick(): Promise<{ added: number; skipped: string[] }>
    /** Arquivos arrastados ou colados (só objetos File de verdade têm caminho). */
    drop(files: File[]): Promise<{ added: number; skipped: string[] }>
    remove(id: string): Promise<void>
    answer(offerId: string, accept: boolean): Promise<void>
    clear(): Promise<void>
    copyLink(): Promise<void>
    openFolder(): Promise<void>
    onChange(listener: (state: TransferState) => void): () => void
  }
  sql: {
    list(): Promise<{ connections: SqlConnection[]; secure: boolean }>
    /** Senha: texto novo, `null` mantém, `''` apaga. `secure`: a senha foi para o cofre do sistema. */
    save(input: SqlConnectionInput): Promise<{ connection: SqlConnection; secure: boolean }>
    remove(id: string): Promise<void>
    test(input: SqlConnectionInput): Promise<{ ms: number; version: string }>
    databases(id: string): Promise<string[]>
    tables(id: string, database: string): Promise<SchemaTable[]>
    columns(id: string, database: string, table: string): Promise<SchemaColumn[]>
    run(
      runId: string,
      id: string,
      database: string,
      sql: string,
      opts: { locked: boolean; confirmed?: boolean },
    ): Promise<SqlRunResult>
    /** Confirma ou desfaz uma alteração em prévia. */
    finish(pendingId: string, action: 'commit' | 'rollback'): Promise<void>
    /** A prévia acabou sem você decidir (tempo esgotado ou app fechando): foi desfeita. */
    onPendingEnded(listener: (payload: { pendingId: string; outcome: 'expirou' }) => void): () => void
    history(filter: SqlHistoryFilter): Promise<SqlHistoryEntry[]>
    clearHistory(): Promise<void>
    /** Eventos que só a tela vê (abrir e fechar o cadeado). */
    logLock(connId: string, database: string, note: string): Promise<void>
    /** Escolher o arquivo do certificado da empresa. */
    pickCa(): Promise<string | null>
    /** Escolhe o arquivo de um banco SQLite (caminho completo, ou null se cancelou). */
    pickSqlite(): Promise<string | null>
    /** Tabelas, colunas e índices do banco inteiro (diagrama e comparação). */
    schema(id: string, database: string): Promise<SchemaSnapshot>
    /** Salva o resultado num arquivo escolhido na janela do sistema. Devolve o caminho, ou null se cancelou. */
    exportResult(
      format: ExportFormat,
      result: Pick<SqlResult, 'columns' | 'rows'>,
      suggestedName: string,
    ): Promise<string | null>
    cancel(runId: string): Promise<void>
    agentStatus(): Promise<SqlAgentStatus>
    agentSend(
      chatId: string,
      id: string,
      database: string,
      turns: ChatTurn[],
      editorSql: string,
    ): Promise<void>
    agentStop(chatId: string): Promise<void>
    onAgentEvent(listener: (payload: { chatId: string; event: AssistantEvent }) => void): () => void
  }
  http: {
    /** Envia do processo principal. Os segredos ("env:NOME") são lidos lá e não voltam. */
    send(input: HttpSendInput): Promise<HttpSendResult>
    /** Nomes (só os nomes) das variáveis do .env do app que podem ser usadas como segredo. */
    secretNames(): Promise<string[]>
  }
  projects: {
    config(): Promise<ProjectsConfig>
    /** Pergunta a pasta e liga ao cliente (cria o cliente se o nome for novo). `null` se cancelado. */
    addFolder(groupName: string): Promise<ProjectsConfig | null>
    removeFolder(groupId: string, folder: string): Promise<ProjectsConfig>
    renameGroup(groupId: string, name: string): Promise<ProjectsConfig>
    /** Comandos próprios de um repositório (substitui a lista). */
    saveCommands(repo: string, commands: CustomCommand[]): Promise<ProjectsConfig>
    /** Estado do git (só leitura) e comandos de todos os repositórios cadastrados. */
    scan(): Promise<RepoStatus[]>
    /** Arquivos com nome de senha soltos nas pastas do cliente (só nomes, nunca o conteúdo). */
    looseFiles(groupId: string): Promise<string[]>
    runs(): Promise<RunInfo[]>
    /** Roda um comando da lista do repositório. A saída chega por `onRunEvent`. */
    run(repo: string, commandId: string): Promise<RunInfo>
    stop(runId: string): Promise<void>
    /** Tira da lista um comando que já terminou. */
    dismiss(runId: string): Promise<void>
    /** Abre no VS Code; sem ele, abre a pasta. Devolve o que abriu. */
    openEditor(repo: string): Promise<'editor' | 'folder'>
    openTerminal(repo: string): Promise<void>
    reveal(path: string): Promise<void>
    /** Abre no navegador um endereço local anunciado por um comando. */
    openUrl(url: string): Promise<void>
    onRunEvent(listener: (event: RunEvent) => void): () => void
  }
  proposals: {
    load(): Promise<ProposalsFile>
    /** Grava a lista inteira de propostas. Devolve o que ficou gravado. */
    save(file: ProposalsFile): Promise<ProposalsFile>
    /** Gera o PDF e pergunta onde salvar. Devolve o caminho ou `null` se cancelado. */
    exportPdf(proposal: Proposal): Promise<string | null>
    /** Guarda uma cópia do PDF em Propostas/PDF. Devolve o caminho relativo. */
    archivePdf(proposal: Proposal): Promise<string>
    /** Mostra a pasta Propostas (ou um arquivo dela) no explorador. */
    reveal(rel?: string): Promise<void>
    /** A lista mudou por fora (rascunho criado pelo assistente). */
    onChanged(listener: () => void): () => void
  }
  files: {
    /** Arquivos de qualquer lugar do computador, escolhidos no diálogo. */
    open(filters?: FileFilter[], multiple?: boolean): Promise<OpenedFile[]>
    /** Todos os arquivos com as extensões dadas dentro de uma pasta escolhida. */
    openFolder(extensions: string[]): Promise<OpenedFile[]>
    /** Diálogo "Salvar como". Devolve o caminho salvo ou `null`. */
    saveAs(defaultName: string, content: string, filters?: FileFilter[]): Promise<string | null>
  }
  kv: {
    get(key: string): Promise<string | null>
    set(key: string, value: string): Promise<void>
  }
  window: {
    setFullScreen(on: boolean): Promise<void>
    /**
     * Tema dos controles nativos (menus, calendário, barras de rolagem) e cor de fundo
     * da janela. 'system' segue o sistema operacional.
     */
    setTheme(mode: 'light' | 'dark' | 'system', background: string): Promise<void>
    /** Tamanho de tudo na janela (texto e telas), 1 = 100%. */
    setZoom(factor: number): Promise<void>
    /** Ícone da janela e da bandeja: PNG ou JPG em data URL; `null` volta ao ícone do app. */
    setIcon(dataUrl: string | null): Promise<void>
  }
  app: {
    version(): Promise<string>
    onCommand(listener: (command: AppCommand) => void): () => void
  }
  /** Atualização automática pelas Releases do GitHub (veja docs/VERSOES.md). */
  updates: {
    info(): Promise<UpdateInfo>
    /** Procura agora, mesmo com a busca automática desligada. */
    check(): Promise<UpdateInfo>
    /** Fecha o app, instala a versão já baixada e reabre. */
    install(): Promise<void>
    setAuto(on: boolean): Promise<UpdateInfo>
    /** Abre no navegador a página da versão no GitHub. */
    openNotes(version: string): Promise<void>
    onChanged(listener: (info: UpdateInfo) => void): () => void
  }
}

/** Resposta de "Executar" no cliente SQL. */
export type SqlRunResult =
  | { kind: 'result'; result: SqlResult; readOnly: boolean; wrote: boolean }
  /**
   * Precisa de confirmação antes de rodar: a tela pergunta e manda de novo com `confirmed`.
   * `typed`: produção, digite "produção". `irreversible`: não dá para desfazer depois.
   */
  | {
      kind: 'confirm'
      reason: string
      env: SqlEnv
      project: string
      typed: boolean
      irreversible: boolean
    }
  /** Rodou numa transação aberta: mostra quantas linhas mudariam; confirme ou desfaça até `expiresAt`. */
  | {
      kind: 'preview'
      pendingId: string
      result: SqlResult
      expiresAt: number
      /** UPDATE/DELETE sem WHERE. */
      noWhere: boolean
    }

export interface SqlHistoryFilter {
  connId?: string | null
  who?: 'voce' | 'agente' | null
  kinds?: SqlHistoryEntry['kind'][] | null
  query?: string | null
  limit?: number
}
