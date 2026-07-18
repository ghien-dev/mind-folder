import { createContext, useContext, useEffect, useState } from 'react'
import { useAppState } from '../store'
import { readContent } from '../repo'
import { contentVaultOf } from '../drive/manifest'
import { getPlugin } from '../plugins/registry'
import { displayName, displayNoteType } from '../crypto/node'

const EmbedDepth = createContext(0)
const MAX_DEPTH = 3

/** Render một note khác ở chế độ read-only (cú pháp ![[id]] trong Document) */
export function NoteEmbed({ noteId }: { noteId: string }) {
  const depth = useContext(EmbedDepth)
  const { manifest, metaCache, vaultKeys } = useAppState()
  const node = manifest.nodes[noteId]
  const [content, setContent] = useState<string | null>(null)

  // Note nhúng có thể thuộc một Két sắt khác với két đang mở — kiểm tra đúng két của nó
  const embedVaultRoot = node ? contentVaultOf(manifest, node.id) : null
  const encryptedLocked = !!embedVaultRoot && !vaultKeys[embedVaultRoot]

  useEffect(() => {
    if (!node || node.type !== 'file' || encryptedLocked) return
    let cancelled = false
    void readContent(noteId)
      .then((text) => !cancelled && setContent(text ?? ''))
      .catch(() => !cancelled && setContent(null))
    return () => {
      cancelled = true
    }
  }, [noteId, node, encryptedLocked])

  if (!node || node.type !== 'file') {
    return <div className="note-embed note-embed-missing">⚠️ Không tìm thấy note «{noteId}»</div>
  }

  // Note nằm trong Két sắt mà phiên chưa mở khoá — nêu lý do thay vì hiện trống
  if (encryptedLocked) {
    return (
      <div className="note-embed note-embed-missing">
        🔐 Note này nằm trong một Két sắt chưa mở. Mở két đó để xem nội dung.
      </div>
    )
  }

  const noteType = displayNoteType(node, metaCache[node.id])
  const plugin = getPlugin(noteType)
  if (!plugin) {
    return <div className="note-embed note-embed-missing">⚠️ Không có plugin cho loại «{noteType}»</div>
  }
  if (content === null) return <div className="note-embed">Đang tải…</div>

  return (
    <div className="note-embed">
      <div className="note-embed-header">
        <span className="note-embed-icon">{plugin.icon}</span>
        <span className="note-embed-title">{displayName(node, metaCache[node.id])}</span>
        <span className="note-embed-type">{plugin.name}</span>
      </div>
      <div className="note-embed-body">
        {depth >= MAX_DEPTH ? (
          <div className="note-embed-missing">Đã đạt độ sâu nhúng tối đa</div>
        ) : (
          <EmbedDepth.Provider value={depth + 1}>
            <plugin.Embed content={content} />
          </EmbedDepth.Provider>
        )}
      </div>
    </div>
  )
}
