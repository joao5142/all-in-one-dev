import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import { IPC, type AppCommand, type DevSuiteApi } from '../shared/ipc'
import type { LibraryArea } from '../shared/library'
import type { UpdateInfo } from '../shared/updates'

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, payload: T): void => listener(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

/** Ponte segura: a interface só enxerga estas funções, nunca o `ipcRenderer`. */
const api: DevSuiteApi = {
  library: {
    info: () => ipcRenderer.invoke(IPC.libraryInfo),
    chooseRoot: () => ipcRenderer.invoke(IPC.libraryChooseRoot),
    confirmRoot: () => ipcRenderer.invoke(IPC.libraryConfirmRoot),
    tree: (area) => ipcRenderer.invoke(IPC.libraryTree, area),
    scan: (area, exts) => ipcRenderer.invoke(IPC.libraryScan, area, exts),
    read: (area, path) => ipcRenderer.invoke(IPC.libraryRead, area, path),
    write: (area, path, content) => ipcRenderer.invoke(IPC.libraryWrite, area, path, content),
    create: (area, parent, name, kind, content) =>
      ipcRenderer.invoke(IPC.libraryCreate, area, parent, name, kind, content),
    rename: (area, path, name) => ipcRenderer.invoke(IPC.libraryRename, area, path, name),
    move: (area, path, target) => ipcRenderer.invoke(IPC.libraryMove, area, path, target),
    trash: (area, path) => ipcRenderer.invoke(IPC.libraryTrash, area, path),
    reveal: (area, path) => ipcRenderer.invoke(IPC.libraryReveal, area, path),
    importFiles: (area, target, filters) => ipcRenderer.invoke(IPC.libraryImport, area, target, filters),
    asset: (area, path) => ipcRenderer.invoke(IPC.libraryAsset, area, path),
    saveAsset: (area, folder, name, data) =>
      ipcRenderer.invoke(IPC.librarySaveAsset, area, folder, name, data),
    onChanged: (listener) => subscribe<LibraryArea>(IPC.libraryChanged, listener),
  },
  backup: {
    choose: () => ipcRenderer.invoke(IPC.backupChoose),
    run: () => ipcRenderer.invoke(IPC.backupRun),
    disable: () => ipcRenderer.invoke(IPC.backupDisable),
  },
  hours: {
    config: () => ipcRenderer.invoke(IPC.hoursConfig),
    saveBranding: (input) => ipcRenderer.invoke(IPC.hoursSaveBranding, input),
    saveProject: (input) => ipcRenderer.invoke(IPC.hoursSaveProject, input),
    removeProject: (id) => ipcRenderer.invoke(IPC.hoursRemoveProject, id),
    months: (projectId) => ipcRenderer.invoke(IPC.hoursMonths, projectId),
    month: (projectId, month) => ipcRenderer.invoke(IPC.hoursMonth, projectId, month),
    addEntry: (projectId, input) => ipcRenderer.invoke(IPC.hoursAddEntry, projectId, input),
    updateEntry: (projectId, entryId, input) =>
      ipcRenderer.invoke(IPC.hoursUpdateEntry, projectId, entryId, input),
    removeEntry: (projectId, entryId) => ipcRenderer.invoke(IPC.hoursRemoveEntry, projectId, entryId),
    exportPdf: (projectId, month) => ipcRenderer.invoke(IPC.hoursExportPdf, projectId, month),
    reportReady: (error) => ipcRenderer.send(IPC.hoursReportReady, error),
    mcpInfo: () => ipcRenderer.invoke(IPC.hoursMcpInfo),
    reveal: (projectId) => ipcRenderer.invoke(IPC.hoursReveal, projectId),
    updateDraft: (projectId) => ipcRenderer.invoke(IPC.hoursUpdateDraft, projectId),
    updateWrite: (token) => ipcRenderer.invoke(IPC.hoursUpdateWrite, token),
    updateSave: (token, items) => ipcRenderer.invoke(IPC.hoursUpdateSave, token, items),
    onChanged: (listener) => subscribe<void>(IPC.hoursChanged, listener),
  },
  assistant: {
    status: () => ipcRenderer.invoke(IPC.assistantStatus),
    saveSettings: (input) => ipcRenderer.invoke(IPC.assistantSaveSettings, input),
    addReadFolder: () => ipcRenderer.invoke(IPC.assistantAddReadFolder),
    removeReadFolder: (name) => ipcRenderer.invoke(IPC.assistantRemoveReadFolder, name),
    gitAuthors: () => ipcRenderer.invoke(IPC.assistantGitAuthors),
    openEnvFile: () => ipcRenderer.invoke(IPC.assistantOpenEnv),
    send: (chatId, turns) => ipcRenderer.invoke(IPC.assistantSend, chatId, turns),
    stop: (chatId) => ipcRenderer.invoke(IPC.assistantStop, chatId),
    onEvent: (listener) => subscribe(IPC.assistantEvent, listener),
    apply: (id) => ipcRenderer.invoke(IPC.assistantApply, id),
    undo: (id) => ipcRenderer.invoke(IPC.assistantUndo, id),
    discard: (id) => ipcRenderer.invoke(IPC.assistantDiscard, id),
  },
  docs: {
    exportPdf: (input) => ipcRenderer.invoke(IPC.docsExportPdf, input),
    importLegacy: () => ipcRenderer.invoke(IPC.docsImportLegacy),
  },
  email: {
    accounts: () => ipcRenderer.invoke(IPC.emailAccounts),
    guess: (email) => ipcRenderer.invoke(IPC.emailGuess, email),
    test: (input) => ipcRenderer.invoke(IPC.emailTest, input),
    save: (input) => ipcRenderer.invoke(IPC.emailSave, input),
    remove: (id) => ipcRenderer.invoke(IPC.emailRemove, id),
    list: (options) => ipcRenderer.invoke(IPC.emailList, options),
    read: (accountId, uid) => ipcRenderer.invoke(IPC.emailRead, accountId, uid),
    history: (accountId, address) => ipcRenderer.invoke(IPC.emailHistory, accountId, address),
    saveAttachment: (accountId, uid, index) =>
      ipcRenderer.invoke(IPC.emailSaveAttachment, accountId, uid, index),
    openAppPasswords: () => ipcRenderer.invoke(IPC.emailAppPasswords),
  },
  transfer: {
    state: () => ipcRenderer.invoke(IPC.transferState),
    start: () => ipcRenderer.invoke(IPC.transferStart),
    stop: () => ipcRenderer.invoke(IPC.transferStop),
    checkFirewall: () => ipcRenderer.invoke(IPC.transferFirewall),
    allowFirewall: () => ipcRenderer.invoke(IPC.transferAllow),
    pick: () => ipcRenderer.invoke(IPC.transferPick),
    // O caminho sai do próprio arquivo arrastado: a tela não consegue pedir um caminho qualquer.
    drop: (files) =>
      ipcRenderer.invoke(
        IPC.transferDrop,
        files.map((file) => webUtils.getPathForFile(file)).filter(Boolean),
      ),
    remove: (id) => ipcRenderer.invoke(IPC.transferRemove, id),
    answer: (id, accept) => ipcRenderer.invoke(IPC.transferAnswer, id, accept),
    clear: () => ipcRenderer.invoke(IPC.transferClear),
    copyLink: () => ipcRenderer.invoke(IPC.transferCopy),
    openFolder: () => ipcRenderer.invoke(IPC.transferFolder),
    onChange: (listener) => subscribe(IPC.transferEvent, listener),
  },
  sql: {
    list: () => ipcRenderer.invoke(IPC.sqlList),
    save: (input) => ipcRenderer.invoke(IPC.sqlSave, input),
    remove: (id) => ipcRenderer.invoke(IPC.sqlRemove, id),
    test: (input) => ipcRenderer.invoke(IPC.sqlTest, input),
    databases: (id) => ipcRenderer.invoke(IPC.sqlDatabases, id),
    tables: (id, database) => ipcRenderer.invoke(IPC.sqlTables, id, database),
    columns: (id, database, table) => ipcRenderer.invoke(IPC.sqlColumns, id, database, table),
    run: (runId, id, database, sql, opts) => ipcRenderer.invoke(IPC.sqlRun, runId, id, database, sql, opts),
    cancel: (runId) => ipcRenderer.invoke(IPC.sqlCancel, runId),
    agentStatus: () => ipcRenderer.invoke(IPC.sqlAgentStatus),
    agentSend: (chatId, id, database, turns, editorSql) =>
      ipcRenderer.invoke(IPC.sqlAgentSend, chatId, id, database, turns, editorSql),
    agentStop: (chatId) => ipcRenderer.invoke(IPC.sqlAgentStop, chatId),
    finish: (pendingId, action) => ipcRenderer.invoke(IPC.sqlFinish, pendingId, action),
    onPendingEnded: (listener) => subscribe(IPC.sqlPendingEnded, listener),
    history: (filter) => ipcRenderer.invoke(IPC.sqlHistory, filter),
    clearHistory: () => ipcRenderer.invoke(IPC.sqlHistoryClear),
    logLock: (connId, database, note) => ipcRenderer.invoke(IPC.sqlHistoryLog, connId, database, note),
    pickCa: () => ipcRenderer.invoke(IPC.sqlPickCa),
    pickSqlite: () => ipcRenderer.invoke(IPC.sqlPickSqlite),
    schema: (id, database) => ipcRenderer.invoke(IPC.sqlSchema, id, database),
    exportResult: (format, result, suggestedName) =>
      ipcRenderer.invoke(IPC.sqlExport, format, result, suggestedName),
    onAgentEvent: (listener) => subscribe(IPC.sqlAgentEvent, listener),
  },
  http: {
    send: (input) => ipcRenderer.invoke(IPC.httpSend, input),
    secretNames: () => ipcRenderer.invoke(IPC.httpSecretNames),
  },
  projects: {
    config: () => ipcRenderer.invoke(IPC.projectsConfig),
    addFolder: (groupName) => ipcRenderer.invoke(IPC.projectsAddFolder, groupName),
    removeFolder: (groupId, folder) => ipcRenderer.invoke(IPC.projectsRemoveFolder, groupId, folder),
    renameGroup: (groupId, name) => ipcRenderer.invoke(IPC.projectsRenameGroup, groupId, name),
    saveCommands: (repo, commands) => ipcRenderer.invoke(IPC.projectsSaveCommands, repo, commands),
    scan: () => ipcRenderer.invoke(IPC.projectsScan),
    looseFiles: (groupId) => ipcRenderer.invoke(IPC.projectsLooseFiles, groupId),
    runs: () => ipcRenderer.invoke(IPC.projectsRuns),
    run: (repo, commandId) => ipcRenderer.invoke(IPC.projectsRun, repo, commandId),
    stop: (runId) => ipcRenderer.invoke(IPC.projectsStop, runId),
    dismiss: (runId) => ipcRenderer.invoke(IPC.projectsDismiss, runId),
    openEditor: (repo) => ipcRenderer.invoke(IPC.projectsOpenEditor, repo),
    openTerminal: (repo) => ipcRenderer.invoke(IPC.projectsOpenTerminal, repo),
    reveal: (path) => ipcRenderer.invoke(IPC.projectsReveal, path),
    openUrl: (url) => ipcRenderer.invoke(IPC.projectsOpenUrl, url),
    onRunEvent: (listener) => subscribe(IPC.projectsRunEvent, listener),
  },
  proposals: {
    load: () => ipcRenderer.invoke(IPC.proposalsLoad),
    save: (file) => ipcRenderer.invoke(IPC.proposalsSave, file),
    exportPdf: (proposal) => ipcRenderer.invoke(IPC.proposalsExportPdf, proposal),
    archivePdf: (proposal) => ipcRenderer.invoke(IPC.proposalsArchivePdf, proposal),
    reveal: (rel) => ipcRenderer.invoke(IPC.proposalsReveal, rel),
    onChanged: (listener) => subscribe<void>(IPC.proposalsChanged, listener),
  },
  files: {
    open: (filters, multiple) => ipcRenderer.invoke(IPC.filesOpen, filters, multiple),
    openFolder: (exts) => ipcRenderer.invoke(IPC.filesOpenFolder, exts),
    saveAs: (name, content, filters) => ipcRenderer.invoke(IPC.filesSaveAs, name, content, filters),
  },
  kv: {
    get: (key) => ipcRenderer.invoke(IPC.kvGet, key),
    set: (key, value) => ipcRenderer.invoke(IPC.kvSet, key, value),
  },
  window: {
    setFullScreen: (on) => ipcRenderer.invoke(IPC.windowSetFullScreen, on),
    setTheme: (mode, background) => ipcRenderer.invoke(IPC.windowSetTheme, mode, background),
    setZoom: (factor) => ipcRenderer.invoke(IPC.windowSetZoom, factor),
    setIcon: (dataUrl) => ipcRenderer.invoke(IPC.windowSetIcon, dataUrl),
  },
  app: {
    version: () => ipcRenderer.invoke(IPC.appVersion),
    onCommand: (listener) => subscribe<AppCommand>(IPC.appCommand, listener),
  },
  updates: {
    info: () => ipcRenderer.invoke(IPC.updatesInfo),
    check: () => ipcRenderer.invoke(IPC.updatesCheck),
    install: () => ipcRenderer.invoke(IPC.updatesInstall),
    setAuto: (on) => ipcRenderer.invoke(IPC.updatesSetAuto, on),
    openNotes: (version) => ipcRenderer.invoke(IPC.updatesOpenNotes, version),
    onChanged: (listener) => subscribe<UpdateInfo>(IPC.updatesChanged, listener),
  },
}

contextBridge.exposeInMainWorld('api', api)
