import { useState } from 'react'
import { useAppState } from '../store'
import { listChildren } from '../repo'
import { moveNodeWithGate } from '../actions'
import { type AnyNode } from '../drive/manifest'
import { displayName, displayNoteType } from '../crypto/node'
import { getPlugin } from '../plugins/registry'
import { VaultIcon, FolderIcon, EmptyFolderIcon } from './VaultIcon'
import { VaultFab } from './VaultFab'

type ViewMode = 'grid' | 'list'

/** Khung nhìn trung tâm kiểu Explorer: nội dung của thư mục đang chọn */
export function FolderView({
  folderId,
  onOpenFolder,
  onOpenFile,
  onContextMenu,
  onEmptyContextMenu,
  onUnlock,
  onCreate,
}: {
  folderId: string
  onOpenFolder: (id: string) => void
  onOpenFile: (id: string) => void
  onContextMenu: (e: React.MouseEvent, node: AnyNode) => void
  /** Chuột phải vào vùng trống → menu tạo mới */
  onEmptyContextMenu: (e: React.MouseEvent) => void
  onUnlock: (vaultId: string) => void
  onCreate: (parentId: string) => void
}) {
  const state = useAppState()
  const [mode, setMode] = useState<ViewMode>(
    () => (localStorage.getItem('polynote:viewmode') as ViewMode) || 'grid',
  )
  const folder = state.manifest.nodes[folderId]
  const locked = !!folder?.vault && !state.vaultKeys[folderId]
  const items = locked ? [] : listChildren(folderId)

  const setViewMode = (m: ViewMode) => {
    setMode(m)
    localStorage.setItem('polynote:viewmode', m)
  }

  const open = (node: AnyNode) =>
    node.type === 'folder' ? onOpenFolder(node.id) : onOpenFile(node.id)

  // Két chưa mở: không hiện gì bên trong, kể cả số lượng mục
  if (locked) {
    return (
      <div className="folder-view">
        <div className="empty-state vault-locked">
          <VaultIcon size={64} />
          <h2>Két sắt đang khoá</h2>
          <p>Nhập passphrase của két này để xem nội dung bên trong.</p>
          <button className="btn btn-primary" onClick={() => onUnlock(folderId)}>
            Mở khoá
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="folder-view" onContextMenu={onEmptyContextMenu}>
      <div className="folder-view-toolbar">
        {/* Cố tình KHÔNG đếm số Két sắt đang ẩn ở đây: nói "có 3 két đang ẩn" là
            tiết lộ đúng cái mà việc ẩn định giấu đi. */}
        <span className="folder-count">{items.length} mục</span>
        <span className="spacer" />
        <button
          className={`toolbar-btn${mode === 'grid' ? ' active' : ''}`}
          title="Dạng lưới"
          onClick={() => setViewMode('grid')}
        >
          ▦
        </button>
        <button
          className={`toolbar-btn${mode === 'list' ? ' active' : ''}`}
          title="Dạng danh sách"
          onClick={() => setViewMode('list')}
        >
          ☰
        </button>
      </div>

      {items.length === 0 ? (
        <div className="empty-state">
          <button
            className="empty-create"
            title="Tạo mục mới trong thư mục này"
            onClick={() => onCreate(folderId)}
          >
            <EmptyFolderIcon />
          </button>
          <p>Thư mục trống — bấm vào biểu tượng để thêm mục mới</p>
        </div>
      ) : mode === 'grid' ? (
        <div className="item-grid">
          {items.map((node) => (
            <ItemCard
              key={node.id}
              node={node}
              metaName={displayName(node, state.metaCache[node.id])}
              onOpen={() => open(node)}
              onContextMenu={(e) => {
                e.stopPropagation()
                onContextMenu(e, node)
              }}
            />
          ))}
        </div>
      ) : (
        <table className="item-table">
          <thead>
            <tr>
              <th>Tên</th>
              <th>Loại</th>
              <th>Sửa lúc</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((node) => (
              <ItemRow
                key={node.id}
                node={node}
                metaName={displayName(node, state.metaCache[node.id])}
                onOpen={() => open(node)}
                onContextMenu={(e) => {
                e.stopPropagation()
                onContextMenu(e, node)
              }}
              />
            ))}
          </tbody>
        </table>
      )}

      <VaultFab folderId={folderId} />
    </div>
  )
}

function useDragHandlers(node: AnyNode) {
  const [dragOver, setDragOver] = useState(false)

  // File cũng nhận được mục con (kiểu Notion), nên nó cũng là đích thả hợp lệ
  const canAccept = true

  return {
    dragOver,
    props: {
      draggable: true,
      onDragStart: (e: React.DragEvent) => e.dataTransfer.setData('text/polynote-node', node.id),
      onDragOver: (e: React.DragEvent) => {
        if (!canAccept) return
        e.preventDefault()
        setDragOver(true)
      },
      onDragLeave: () => setDragOver(false),
      onDrop: async (e: React.DragEvent) => {
        if (!canAccept) return
        e.preventDefault()
        setDragOver(false)
        const draggedId = e.dataTransfer.getData('text/polynote-node')
        if (!draggedId) return
        await moveNodeWithGate(draggedId, node.id)
      },
    },
  }
}

/** Icon két chỉ dành cho mục TỰ NÓ là Két sắt — mục bên trong két vẫn giữ icon riêng */
function itemIcon(node: AnyNode, size: number, unlocked: boolean) {
  if (node.vault) return <VaultIcon size={size} open={unlocked} />
  if (node.type === 'folder') return <FolderIcon size={size} />
  const plugin = getPlugin(node.noteType)
  return <span className="item-emoji">{plugin?.icon ?? '📄'}</span>
}

function ItemCard({
  node,
  metaName,
  onOpen,
  onContextMenu,
}: {
  node: AnyNode
  metaName: string
  onOpen: () => void
  onContextMenu: (e: React.MouseEvent) => void
}) {
  const { vaultKeys } = useAppState()
  const { dragOver, props } = useDragHandlers(node)
  const unlocked = !node.vault || !!vaultKeys[node.id]
  return (
    <div
      className={`item-card${node.vault ? ' is-vault' : ''}${dragOver ? ' drag-over' : ''}`}
      onDoubleClick={onOpen}
      onClick={onOpen}
      onContextMenu={onContextMenu}
      {...props}
    >
      <div className="item-card-icon">{itemIcon(node, 34, unlocked)}</div>
      <div className="item-card-name">{metaName}</div>
    </div>
  )
}

function ItemRow({
  node,
  metaName,
  onOpen,
  onContextMenu,
}: {
  node: AnyNode
  metaName: string
  onOpen: () => void
  onContextMenu: (e: React.MouseEvent) => void
}) {
  const { metaCache, vaultKeys } = useAppState()
  const { dragOver, props } = useDragHandlers(node)
  const noteType = displayNoteType(node, metaCache[node.id])
  const unlocked = !node.vault || !!vaultKeys[node.id]
  const typeLabel = node.vault
    ? node.type === 'folder'
      ? 'Két sắt'
      : 'Ghi chú (Két sắt)'
    : node.type === 'folder'
      ? 'Thư mục'
      : (getPlugin(noteType)?.name ?? 'Ghi chú')

  return (
    <tr
      className={`item-row${node.vault ? ' is-vault' : ''}${dragOver ? ' drag-over' : ''}`}
      onClick={onOpen}
      onContextMenu={onContextMenu}
      {...props}
    >
      <td className="item-row-name">
        {itemIcon(node, 18, unlocked)}
        <span>{metaName}</span>
      </td>
      <td>{typeLabel}</td>
      <td>{new Date(node.updatedAt).toLocaleString('vi-VN')}</td>
      <td className="item-row-actions" />
    </tr>
  )
}
