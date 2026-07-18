import { useAppState } from '../store'
import { pathOf, ROOT_ID } from '../drive/manifest'
import { displayName } from '../crypto/node'
import { VaultIcon } from './VaultIcon'

export function Breadcrumb({
  folderId,
  onNavigate,
}: {
  folderId: string
  onNavigate: (id: string) => void
}) {
  const { manifest, metaCache } = useAppState()
  const path = pathOf(manifest, folderId)

  return (
    <nav className="breadcrumb" aria-label="Đường dẫn">
      {path.map((node, i) => {
        const last = i === path.length - 1
        const label = node.id === ROOT_ID ? 'PolyNote' : displayName(node, metaCache[node.id])
        return (
          <span key={node.id} className="breadcrumb-part">
            {i > 0 && <span className="breadcrumb-sep">›</span>}
            <button
              className={`breadcrumb-btn${last ? ' current' : ''}`}
              onClick={() => onNavigate(node.id)}
              disabled={last}
            >
              {node.vault && <VaultIcon size={14} open />}
              {label}
            </button>
          </span>
        )
      })}
    </nav>
  )
}
