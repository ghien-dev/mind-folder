import { useState } from 'react'
import { useAppState } from '../store'
import { pathOf, ROOT_ID, TRASH_ID, type AnyNode } from '../drive/manifest'
import { displayName, displayNoteType } from '../crypto/node'
import { getPlugin } from '../plugins/registry'
import { renameNode } from '../repo'
import { requireVaultKey } from '../gate'
import { TreeLogo } from './TreeLogo'

/** Quá số này thì rút gọn — TreeNotes > … > tên mục */
const MAX_SEGMENTS = 4

/**
 * Đường dẫn của mục đang xem. Dùng chung cho CẢ thư mục lẫn file: một file giờ
 * cũng chứa được mục con, nên nó xứng đáng có đúng đường dẫn như thư mục, chỉ khác
 * là đoạn cuối mang icon của plugin.
 *
 * Đường dẫn dài thì thu về `TreeNotes > … > tên mục`; bấm vào `…` bung lại đầy đủ.
 * Thu gọn ở giữa chứ không cắt đuôi: gốc và mục đang đứng là hai đầu neo người dùng
 * cần nhất, khúc giữa mới là thứ bỏ được.
 */
export function Breadcrumb({
  nodeId,
  onNavigate,
}: {
  nodeId: string
  onNavigate: (id: string) => void
}) {
  const { manifest, metaCache, vaultKeys } = useAppState()
  /** Đã bung đường dẫn nào — đổi mục là tự thu lại, không cần dọn thủ công */
  const [expandedFor, setExpandedFor] = useState<string | null>(null)
  /** Crumb cuối đang được sửa tên — reset mỗi khi đổi mục đang xem */
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)

  const path = pathOf(manifest, nodeId)
  const collapsed = path.length > MAX_SEGMENTS && expandedFor !== nodeId

  const doRename = async (id: string, newName: string) => {
    setRenaming(null)
    if (!(await requireVaultKey(id, 'Cần passphrase để đổi tên mục đã mã hoá'))) return
    await renameNode(id, newName)
  }

  const crumb = (node: AnyNode, last: boolean) => {
    // Gốc chỉ còn logo — tên app đã nằm ngay trên node gốc của cây, và đường dẫn thì
    // luôn thiếu chỗ cho phần đuôi, tức là phần người dùng thực sự cần đọc
    if (node.id === ROOT_ID) {
      return (
        <button
          className={`breadcrumb-btn breadcrumb-root${last ? ' current' : ''}`}
          onClick={() => onNavigate(node.id)}
          disabled={last}
          title="TreeNotes"
          aria-label="TreeNotes"
        >
          <TreeLogo size={16} />
        </button>
      )
    }

    const label = displayName(node, metaCache[node.id])
    // Icon không đổi dù mục là Két sắt hay không — file có emoji, thư mục thì
    // không, y hệt mục thường. "Đây là két" đến từ khung quanh chính nút bấm.
    const icon =
      node.type === 'file' ? (
        <span className="breadcrumb-emoji">
          {getPlugin(displayNoteType(node, metaCache[node.id]))?.icon ?? '📄'}
        </span>
      ) : null
    const vaultCls = node.vault
      ? ` is-vault${vaultKeys[node.id] ? '' : ' is-locked'}`
      : ''

    // Crumb cuối = mục đang xem: không điều hướng đi đâu nữa (đã disabled), nên bấm
    // vào nó thay vào đó mở luôn ô sửa tên — click trên tên đang hiện là lối tắt tới
    // "Đổi tên" mà không cần vòng qua chuột phải
    if (last && node.id !== TRASH_ID) {
      if (renaming?.id === node.id) {
        return (
          <span className="breadcrumb-rename">
            <input
              autoFocus
              value={renaming.name}
              onChange={(e) => setRenaming({ id: node.id, name: e.target.value })}
              onBlur={() => void doRename(node.id, renaming.name)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void doRename(node.id, renaming.name)
                if (e.key === 'Escape') setRenaming(null)
              }}
            />
          </span>
        )
      }
      return (
        <button
          className={`breadcrumb-btn current${vaultCls}`}
          onClick={() => setRenaming({ id: node.id, name: label })}
          title={`${label} — bấm để đổi tên`}
        >
          {icon}
          {label}
        </button>
      )
    }

    return (
      <button
        className={`breadcrumb-btn${last ? ' current' : ''}${vaultCls}`}
        onClick={() => onNavigate(node.id)}
        disabled={last}
        title={label}
      >
        {icon}
        {label}
      </button>
    )
  }

  const sep = <span className="breadcrumb-sep">›</span>

  if (collapsed) {
    const first = path[0]
    const last = path[path.length - 1]
    const hidden = path.length - 2
    return (
      <nav className="breadcrumb" aria-label="Đường dẫn">
        <span className="breadcrumb-part">{crumb(first, false)}</span>
        <span className="breadcrumb-part">
          {sep}
          <button
            className="breadcrumb-btn breadcrumb-more"
            title={`Hiện đầy đủ ${hidden} cấp bị ẩn`}
            onClick={() => setExpandedFor(nodeId)}
          >
            …
          </button>
        </span>
        <span className="breadcrumb-part">
          {sep}
          {crumb(last, true)}
        </span>
      </nav>
    )
  }

  return (
    <nav className="breadcrumb" aria-label="Đường dẫn">
      {path.map((node, i) => (
        <span key={node.id} className="breadcrumb-part">
          {i > 0 && sep}
          {crumb(node, i === path.length - 1)}
        </span>
      ))}
    </nav>
  )
}
