import { useEffect, useState } from 'react'
import { FolderSearch, ImagePlus } from 'lucide-react'
import { baseName, parentOf } from '@shared/library'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { AREA, loadAsset } from '../wiki-links'

interface ImagePreviewProps {
  path: string
  onClose: () => void
  /** Põe a imagem na nota aberta (sem nota aberta, o botão não aparece). */
  onInsert?: () => void
}

/** Uma imagem do cofre, aberta pela lista de pastas. */
export function ImagePreview({ path, onClose, onInsert }: ImagePreviewProps) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    loadAsset(path).then(
      (u) => alive && setUrl(u),
      (err) => alive && setError(errorMessage(err)),
    )
    return () => {
      alive = false
    }
  }, [path])
  return (
    <Modal
      title={baseName(path)}
      subtitle={parentOf(path).split('/').join(' / ')}
      onClose={onClose}
      width="max-w-4xl"
      footer={
        <>
          <Button onClick={() => void api.library.reveal(AREA, path)}>
            <FolderSearch size={14} /> Mostrar no explorador
          </Button>
          {onInsert && (
            <Button variant="primary" onClick={onInsert}>
              <ImagePlus size={14} /> Inserir na nota
            </Button>
          )}
        </>
      }
    >
      <div className="flex min-h-40 items-center justify-center">
        {error && <p className="text-sm text-danger">{error}</p>}
        {url && <img src={url} alt={baseName(path)} className="max-h-[68vh] max-w-full rounded-lg" />}
      </div>
    </Modal>
  )
}
