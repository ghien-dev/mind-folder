import { useEffect, useState } from 'react'
import type { AnyNode } from '../drive/manifest'
import { ROOT_ID } from '../drive/manifest'
import { useAppState } from '../store'
import { renameNode, deleteNode } from '../repo'
import { confirmDialog, requireVaultKey, requirePin } from '../gate'
import { displayName } from '../crypto/node'

export interface MenuTarget {
  node: AnyNode
  x: number
  y: number
}

export function ContextMenu({
  target,
  onClose,
  onCreate,
}: {
  target: MenuTarget
  onClose: () => void
  onCreate: (parentId: string) => void
}) {
  const { metaCache } = useAppState()
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(() => displayName(target.node, metaCache[target.node.id]))

  useEffect(() => {
    const close = () => onClose()
    window.addEventListener('click', close)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('resize', close)
    }
  }, [onClose])

  const isFolder = target.node.type === 'folder'
  const isRoot = target.node.id === ROOT_ID

  const doRename = async () => {
    // Giữ lại tên trước khi đóng menu — sau onClose() component này biến mất cùng
    // state của nó, đọc `name` sau đó là đọc giá trị của một thứ đã chết
    const newName = name
    onClose()
    // Đổi tên node trong Két sắt phải mã hoá lại metadata → cần khoá của két đó
    if (!(await requireVaultKey(target.node.id, 'Cần passphrase để đổi tên mục đã mã hoá'))) {
      return
    }
    await renameNode(target.node.id, newName)
  }

  const doDelete = async () => {
    const label = displayName(target.node, metaCache[target.node.id])

    // Đóng menu TRƯỚC khi mở hộp thoại, không phải sau khi nó đóng: menu ngữ cảnh
    // là một lớp nổi, để nó nằm lại phía sau hộp xác nhận thì màn hình có hai thứ
    // đang tranh nhau nói chuyện. Phần việc còn lại vẫn chạy tiếp bình thường —
    // nó không cần component này còn sống.
    onClose()

    // Xoá một Két sắt là xoá vĩnh viễn thứ không thể dựng lại từ bất kỳ đâu — không
    // có thùng rác, không có mã khôi phục. Bắt nhập PIN để một cú bấm nhầm vào menu
    // chuột phải không đủ để mất cả két.
    if (target.node.vault) {
      if (!(await requirePin(`Xác nhận để xoá Két sắt «${label}»`))) return
    }

    const ok = await confirmDialog(
      `Xoá «${label}»?`,
      isFolder
        ? 'Toàn bộ thư mục con và file bên trong sẽ bị xoá khỏi Google Drive. Không khôi phục được.'
        : 'File sẽ bị xoá khỏi Google Drive. Không khôi phục được.',
      { danger: true, confirmLabel: 'Xoá' },
    )
    if (!ok) return
    await deleteNode(target.node.id)
  }

  return (
    <div
      className="context-menu"
      style={{ left: target.x, top: target.y }}
      onClick={(e) => e.stopPropagation()}
    >
      {renaming ? (
        <div className="context-rename">
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void doRename()
              if (e.key === 'Escape') onClose()
            }}
          />
          <button className="btn btn-primary btn-sm" onClick={() => void doRename()}>
            Lưu
          </button>
        </div>
      ) : (
        <>
          {/* File cũng chứa được mục con, nên "Tạo mới" không còn là đặc quyền của thư mục */}
          <button className="context-item" onClick={() => onCreate(target.node.id)}>
            Tạo mới…
          </button>
          <div className="context-sep" />
          {!isRoot && (
            <>
              <button className="context-item" onClick={() => setRenaming(true)}>
                Đổi tên
              </button>
              <button className="context-item danger" onClick={() => void doDelete()}>
                Xoá
              </button>
            </>
          )}
        </>
      )}
    </div>
  )
}
