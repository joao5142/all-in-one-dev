import { FolderCog, HardDriveDownload, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { relativeTime } from '@/lib/time'
import { useLibrary } from './library-store'

/** Onde a biblioteca fica e como está o backup. Mostrado na tela inicial. */
export function LibraryPanel() {
  const info = useLibrary((s) => s.info)
  const { chooseRoot, chooseBackup, runBackup, disableBackup } = useLibrary.getState()
  if (!info) return null
  const { backup } = info

  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3 text-xs text-ink-muted">
      <div className="flex flex-wrap items-center gap-2">
        <FolderCog size={14} className="flex-none" />
        <span>Biblioteca:</span>
        <span className="truncate font-mono text-ink">{info.root}</span>
        <Button size="sm" variant="ghost" onClick={() => void chooseRoot()}>
          Trocar
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <HardDriveDownload size={14} className="flex-none" />
        <span>Backup:</span>
        {backup.dir ? (
          <>
            <span className="truncate font-mono text-ink">{backup.dir}</span>
            <span className={backup.lastError ? 'text-danger' : undefined}>
              {backup.lastError
                ? `falhou: ${backup.lastError}`
                : backup.lastAt
                  ? `último ${relativeTime(backup.lastAt)}`
                  : 'automático a cada 10 min e ao fechar'}
            </span>
            <Button size="sm" variant="ghost" icon={<RefreshCw size={12} />} onClick={() => void runBackup()}>
              Fazer agora
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void chooseBackup()}>
              Trocar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void disableBackup()}>
              Desligar
            </Button>
          </>
        ) : (
          <>
            <span>desligado</span>
            <Button size="sm" variant="ghost" onClick={() => void chooseBackup()}>
              Escolher pasta de backup
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
