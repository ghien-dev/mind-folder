import { useEffect, useState } from 'react'
import type { AnyNode } from '../drive/manifest'
import { ROOT_ID, TRASH_ID, inTrash, trashRootOf } from '../drive/manifest'
import { useAppState } from '../store'
import { renameNode, purgeBranch, trashNode, restoreNode, emptyTrash, listChildren } from '../repo'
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
  const { metaCache, manifest, showEncrypted } = useAppState()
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
  const isTrash = target.node.id === TRASH_ID
  /** Mục đang nằm TRONG Thùng rác — từ đây xoá là xoá hẳn */
  const trashed = !isTrash && inTrash(manifest, target.node.id)
  /**
   * Thùng rác làm việc theo NHÁNH, không theo từng mục.
   *
   * Cho khôi phục lẻ một mục con giữa nhánh sẽ đẻ ra đúng loại trạng thái nửa vời khó
   * chịu nhất: mục sống nằm bên trong một cha đã xoá, không thấy ở cây sống mà cũng
   * chẳng còn trong thùng. Nên mọi thao tác đều quy về mục người dùng đã bấm Xoá.
   */
  const branch = trashed ? trashRootOf(manifest, target.node.id) : null
  const wholeBranch = !!branch && branch.id !== target.node.id
  const branchName = branch ? displayName(branch, metaCache[branch.id]) : ''

  /**
   * Báo phần còn sót lại — chỉ gọi khi purge THẬT SỰ đã chừa lại thứ gì đó.
   *
   * Nói sau chứ không nói trước, và chỉ nói khi có chuyện thật: một lời nhắc phòng hờ
   * kiểu "nếu bên trong có Két sắt thì…" gắn vào mọi lần xoá sẽ bị đọc lướt qua ngay
   * từ lần thứ hai, đúng lúc nó bắt đầu có nghĩa thì không còn ai đọc nữa.
   */
  const reportKept = (what: string) =>
    confirmDialog(
      'Còn Két sắt bên trong',
      `Đã xoá xong phần đang hiện. Bên trong ${what} vẫn còn Két sắt đang ẩn hoặc chưa mở khoá, cùng đường dẫn tới nó — nên phần đó còn nằm lại trong Thùng rác.\n\nBật Hiện Két sắt (và mở khoá két) rồi xoá lại để xoá hết.`,
      { confirmLabel: 'Đã hiểu', hideCancel: true },
    )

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

  const label = () => displayName(target.node, metaCache[target.node.id])

  /**
   * Xoá thường = bỏ vào Thùng rác. Không hỏi PIN, cũng không hỏi xác nhận: thao tác
   * này đảo ngược được bằng một cú bấm "Khôi phục", nên dựng thêm rào chỉ tổ dạy
   * người dùng bấm qua các hộp thoại mà không đọc.
   */
  const doTrash = () => {
    trashNode(target.node.id)
    onClose()
  }

  const doRestore = async () => {
    if (!branch) return
    const name = label()
    onClose()

    // Bấm lên chính mục đã xoá thì khôi phục thẳng, không hỏi han gì: nó đảo ngược
    // được và cũng chẳng động tới thứ gì khác. Chỉ khi phải kéo theo cả nhánh mới cần
    // nói rõ, vì lúc đó thứ quay lại nhiều hơn thứ người dùng vừa bấm vào.
    if (wholeBranch) {
      const ok = await confirmDialog(
        `Khôi phục cả nhánh «${branchName}»?`,
        `«${name}» nằm bên trong «${branchName}» — thứ đã bị bỏ vào Thùng rác. Không khôi phục riêng một mục giữa nhánh được, nên cả «${branchName}» và toàn bộ bên trong sẽ quay về chỗ cũ.`,
        { confirmLabel: 'Khôi phục cả nhánh' },
      )
      if (!ok) return
    }
    restoreNode(branch.id)
  }

  /** Từ trong Thùng rác: xoá hẳn khỏi Drive, không có đường về */
  const doPurge = async () => {
    if (!branch) return
    const name = label()
    // Đóng menu TRƯỚC khi mở hộp thoại: menu ngữ cảnh là một lớp nổi, để nó nằm lại
    // phía sau hộp xác nhận thì màn hình có hai thứ tranh nhau nói chuyện.
    onClose()

    if (!(await requirePin(`Xác nhận để xoá vĩnh viễn «${wholeBranch ? branchName : name}»`))) {
      return
    }
    const ok = await confirmDialog(
      wholeBranch ? `Xoá vĩnh viễn cả nhánh «${branchName}»?` : `Xoá vĩnh viễn «${name}»?`,
      wholeBranch
        ? `«${name}» nằm bên trong «${branchName}» — thứ đã bị bỏ vào Thùng rác. Không xoá riêng một mục giữa nhánh được, nên cả «${branchName}» và toàn bộ bên trong sẽ bị xoá khỏi Google Drive. Không khôi phục được.`
        : isFolder
          ? 'Toàn bộ thư mục con và file bên trong sẽ bị xoá khỏi Google Drive. Không khôi phục được.'
          : 'File sẽ bị xoá khỏi Google Drive. Không khôi phục được.',
      { danger: true, confirmLabel: wholeBranch ? 'Xoá cả nhánh' : 'Xoá vĩnh viễn' },
    )
    if (!ok) return
    if (await purgeBranch(branch.id)) await reportKept(`«${branchName}»`)
  }

  /** Chuột phải lên chính Thùng rác: dọn sạch những gì đang thấy bên trong */
  const doEmptyTrash = async () => {
    // Đếm trên danh sách ĐANG HIỆN, đúng bằng thứ emptyTrash sẽ xoá. Lấy tổng số mục
    // trong thùng thì con số trong hộp thoại sẽ hứa nhiều hơn thao tác thật sự làm.
    const count = listChildren(TRASH_ID).length
    onClose()
    if (count === 0) return

    if (!(await requirePin('Xác nhận để dọn sạch Thùng rác'))) return
    const ok = await confirmDialog(
      'Dọn sạch Thùng rác?',
      `${count} mục đang hiện trong Thùng rác sẽ bị xoá hẳn khỏi Google Drive, kèm toàn bộ nội dung bên trong chúng. Không khôi phục được.` +
        // Lời nhắc này nói TRƯỚC vì nó đặt lại kỳ vọng cho một thao tác hàng loạt không
        // lùi được — "dọn sạch" mà hoá ra không sạch thì phải biết từ lúc còn hủy được.
        // Cố tình không đếm số mục đang ẩn: một con số cụ thể ở đây chính là tiết lộ
        // đúng cái mà chế độ ẩn két sinh ra để giấu.
        (showEncrypted
          ? ''
          : '\n\nKét sắt đang được ẩn, nên thao tác này chỉ xoá những gì bạn đang nhìn thấy.'),
      { danger: true, confirmLabel: `Xoá ${count} mục` },
    )
    if (!ok) return
    if (await emptyTrash()) await reportKept('Thùng rác')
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
          {isTrash ? (
            <button className="context-item danger" onClick={() => void doEmptyTrash()}>
              Dọn sạch Thùng rác
            </button>
          ) : trashed ? (
            <>
              {/* Nhãn nói thẳng phạm vi: bấm vào một mục con nhưng thứ bị tác động là
                  cả nhánh, giấu điều đó sau chữ "Khôi phục" trơn là bẫy người dùng */}
              <button className="context-item" onClick={() => void doRestore()}>
                {wholeBranch ? `Khôi phục cả nhánh «${branchName}»…` : 'Khôi phục'}
              </button>
              <div className="context-sep" />
              <button className="context-item danger" onClick={() => void doPurge()}>
                {wholeBranch ? `Xoá vĩnh viễn cả nhánh «${branchName}»…` : 'Xoá vĩnh viễn'}
              </button>
            </>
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
                  <button className="context-item danger" onClick={doTrash}>
                    Xoá
                  </button>
                </>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}
