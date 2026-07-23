import { useMemo } from 'react'
import type { Editor } from '@tiptap/react'
import { useAppState } from '../../store'
import { contentVaultOf } from '../../drive/manifest'
import { displayName, displayNoteType } from '../../crypto/node'
import { getPlugin } from '../../plugins/registry'
import { EdMenu, EdMenuItem } from './Toolbar'
import { EmbedIcon } from './icons'

/**
 * Chèn một note khác vào note đang soạn (cú pháp ![[id]]).
 *
 * Nguồn danh sách là manifest trong bộ nhớ — cùng chỗ mà cây thư mục và
 * NoteEmbed đang đọc. Bản trước lấy từ `db.notes`, là bảng còn sót lại của thời
 * app chỉ lưu local: không còn dòng nào ghi vào đó nữa nên menu luôn rỗng.
 */
export function InsertNoteMenu({ editor, noteId }: { editor: Editor; noteId: string }) {
  const { manifest, metaCache, vaultKeys } = useAppState()

  const notes = useMemo(
    () =>
      Object.values(manifest.nodes)
        .filter((n) => n.type === 'file' && n.id !== noteId)
        // Bỏ note nằm trong Két sắt chưa mở: tên của nó còn chưa giải mã được,
        // mà chèn vào cũng chỉ ra một khối báo "két đang khoá".
        .filter((n) => {
          const vault = contentVaultOf(manifest, n.id)
          return !vault || !!vaultKeys[vault]
        })
        .map((n) => ({
          id: n.id,
          name: displayName(n, metaCache[n.id]),
          icon: getPlugin(displayNoteType(n, metaCache[n.id]))?.icon ?? '📄',
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    [manifest, metaCache, vaultKeys, noteId],
  )

  return (
    <EdMenu
      title="Chèn note khác vào đây"
      wide
      trigger={
        <>
          <EmbedIcon />
          <span className="ed-btn-label">Chèn note</span>
        </>
      }
    >
      {(close) =>
        notes.length === 0 ? (
          <EdMenuItem onClick={close}>Chưa có note nào khác để chèn</EdMenuItem>
        ) : (
          notes.map((n) => (
            <EdMenuItem
              key={n.id}
              icon={<span className="ed-menu-emoji">{n.icon}</span>}
              // Hai note trùng tên là chuyện thường — id là thứ phân biệt được
              hint={n.id}
              onClick={() => {
                close()
                editor.chain().focus().insertNoteEmbed(n.id).run()
              }}
            >
              {n.name}
            </EdMenuItem>
          ))
        )
      }
    </EdMenu>
  )
}
