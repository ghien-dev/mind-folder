import { useState } from 'react'
import { useAppState } from '../store'
import { listChildren } from '../repo'
import { moveNodeWithGate } from '../actions'
import { TRASH_ID, type AnyNode } from '../drive/manifest'
import { displayName, displayNoteType } from '../crypto/node'
import { getPlugin } from '../plugins/registry'
import { VaultIcon, FolderIcon, EmptyFolderIcon, TrashIcon } from './VaultIcon'
import { FolderMindmap } from './FolderMindmap'

type ViewMode = 'grid' | 'list' | 'mindmap'

/**
 * Chế độ mở mặc định là Mindmap: bấm một mục trên cây sidebar thì thứ đáng xem
 * nhất là hình dạng của cả nhánh, không phải danh sách một tầng. Lựa chọn của
 * người dùng vẫn thắng và vẫn được nhớ — đây chỉ là chỗ rơi vào khi chưa ai chọn gì.
 */
const DEFAULT_MODE: ViewMode = 'mindmap'
const MODE_STORE = 'polynote:viewmode'

function loadMode(): ViewMode {
  const raw = localStorage.getItem(MODE_STORE)
  return raw === 'grid' || raw === 'list' || raw === 'mindmap' ? raw : DEFAULT_MODE
}

/** `manual` = đúng thứ tự người dùng đã kéo-thả; các khoá còn lại là sắp xếp theo cột */
type SortKey = 'manual' | 'name' | 'type' | 'created' | 'updated'
type SortDir = 'asc' | 'desc'
interface Sort {
  key: SortKey
  dir: SortDir
}

const SORT_STORE = 'polynote:sort'

function loadSort(): Sort {
  try {
    const raw = localStorage.getItem(SORT_STORE)
    if (raw) return JSON.parse(raw) as Sort
  } catch {
    // localStorage hỏng hoặc JSON rác — sắp xếp không đáng để làm sập màn hình
  }
  return { key: 'manual', dir: 'asc' }
}

/** Nhãn loại của một mục — dùng cho cả cột "Loại" lẫn việc sắp xếp theo cột đó */
function typeLabelOf(node: AnyNode, noteType: string): string {
  if (node.vault) return node.type === 'folder' ? 'Két sắt' : 'Ghi chú (Két sắt)'
  if (node.type === 'folder') return 'Thư mục'
  return getPlugin(noteType)?.name ?? 'Ghi chú'
}

/**
 * Sắp xếp để HIỂN THỊ. Không đụng gì tới `order` đã lưu — đây là cách nhìn, còn thứ
 * tự thật vẫn nguyên, nên tắt sắp xếp đi là thấy lại đúng cây mình đã kéo-thả.
 */
function sortItems(
  items: AnyNode[],
  sort: Sort,
  metaCache: Record<string, { name: string; noteType?: string }>,
): AnyNode[] {
  if (sort.key === 'manual') return items

  const sign = sort.dir === 'asc' ? 1 : -1
  const name = (n: AnyNode) => displayName(n, metaCache[n.id])

  return [...items].sort((a, b) => {
    let cmp = 0
    switch (sort.key) {
      case 'name':
        cmp = name(a).localeCompare(name(b), 'vi')
        break
      case 'type':
        cmp = typeLabelOf(a, displayNoteType(a, metaCache[a.id])).localeCompare(
          typeLabelOf(b, displayNoteType(b, metaCache[b.id])),
          'vi',
        )
        break
      case 'created':
        cmp = a.createdAt - b.createdAt
        break
      case 'updated':
        cmp = a.updatedAt - b.updatedAt
        break
    }
    // Hoà thì rơi về tên, để danh sách không tự đổi chỗ giữa các lần render
    return (cmp || name(a).localeCompare(name(b), 'vi')) * sign
  })
}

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
  const [mode, setMode] = useState<ViewMode>(loadMode)
  const [sort, setSortState] = useState<Sort>(loadSort)
  const folder = state.manifest.nodes[folderId]
  const locked = !!folder?.vault && !state.vaultKeys[folderId]

  const setViewMode = (m: ViewMode) => {
    setMode(m)
    localStorage.setItem(MODE_STORE, m)
  }

  const setSort = (s: Sort) => {
    setSortState(s)
    localStorage.setItem(SORT_STORE, JSON.stringify(s))
  }

  /**
   * Bấm một cột: tăng dần → giảm dần → trở về thứ tự thủ công.
   *
   * Có đường quay lại `manual` vì thứ tự kéo-thả là dữ liệu người dùng tự đặt; khoá
   * cứng màn hình vào một cột sẽ khiến công sức sắp xếp đó không còn xem lại được.
   */
  const cycleSort = (key: SortKey) => {
    if (sort.key !== key) setSort({ key, dir: 'asc' })
    else if (sort.dir === 'asc') setSort({ key, dir: 'desc' })
    else setSort({ key: 'manual', dir: 'asc' })
  }

  const items = locked ? [] : sortItems(listChildren(folderId), sort, state.metaCache)

  const open = (node: AnyNode) =>
    node.type === 'folder' ? onOpenFolder(node.id) : onOpenFile(node.id)

  // Két chưa mở: không hiện gì bên trong, kể cả số lượng mục
  if (locked) {
    return (
      <div className="folder-view">
        {/* Két khoá hiện y như một thư mục trống: biểu tượng ở giữa CHÍNH LÀ nút mở.
            Không đập hộp thoại passphrase vào mặt người dùng ngay lúc họ bước vào —
            họ phải chủ động bấm thì việc hỏi mật khẩu mới là thứ họ yêu cầu. */}
        <div className="empty-state vault-locked">
          <button
            className="empty-create"
            title="Bấm để mở Két sắt này"
            onClick={() => onUnlock(folderId)}
          >
            <VaultIcon size={64} />
          </button>
          <h2>Két sắt đang khoá</h2>
          <p>Bấm vào biểu tượng để nhập passphrase và xem nội dung bên trong.</p>
        </div>
      </div>
    )
  }

  const toolbar = (
    <div className="folder-view-toolbar">
      {/* Cố tình KHÔNG đếm số Két sắt đang ẩn ở đây: nói "có 3 két đang ẩn" là
          tiết lộ đúng cái mà việc ẩn định giấu đi. */}
      <span className="folder-count">{items.length} mục</span>
      <span className="spacer" />
      <button
        className={`toolbar-btn${mode === 'mindmap' ? ' active' : ''}`}
        title="Dạng mindmap"
        onClick={() => setViewMode('mindmap')}
      >
        ⛬
      </button>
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
  )

  // Mindmap tự quản lấy khung của nó: canvas phải chiếm đúng phần còn lại và tự
  // cuộn bằng cách kéo khung, nên không đi qua nhánh cuộn dọc bên dưới. Thư mục
  // rỗng cũng vẫn vẽ — còn mỗi node gốc, nhưng từ đó [Tab] tạo được mục đầu tiên.
  if (mode === 'mindmap') {
    return (
      <div className="folder-view is-mindmap">
        {toolbar}
        <FolderMindmap
          folderId={folderId}
          onOpenFolder={onOpenFolder}
          onOpenFile={onOpenFile}
          onContextMenu={onContextMenu}
          onEmptyContextMenu={onEmptyContextMenu}
          onUnlock={onUnlock}
          onCreate={onCreate}
        />
      </div>
    )
  }

  return (
    <div className="folder-view" onContextMenu={onEmptyContextMenu}>
      {toolbar}

      {items.length === 0 ? (
        folderId === TRASH_ID ? (
          // Thùng rác rỗng KHÔNG mời tạo mục mới — không ai vào thùng rác để thêm gì
          <div className="empty-state">
            <TrashIcon size={72} />
            <p>Thùng rác trống</p>
          </div>
        ) : (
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
        )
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
              <SortHeader label="Tên" col="name" sort={sort} onSort={cycleSort} />
              <SortHeader label="Loại" col="type" sort={sort} onSort={cycleSort} />
              <SortHeader label="Tạo lúc" col="created" sort={sort} onSort={cycleSort} />
              <SortHeader label="Cập nhật lúc" col="updated" sort={sort} onSort={cycleSort} />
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
    </div>
  )
}

/** Ô tiêu đề bấm được. Mũi tên chỉ hiện ở cột đang sắp xếp — cột nào cũng đeo một
 *  mũi tên mờ thì không còn đọc ra được cái nào đang có hiệu lực. */
function SortHeader({
  label,
  col,
  sort,
  onSort,
}: {
  label: string
  col: SortKey
  sort: Sort
  onSort: (key: SortKey) => void
}) {
  const active = sort.key === col
  return (
    <th className={`item-th${active ? ' sorted' : ''}`}>
      <button
        className="item-th-btn"
        title={
          active && sort.dir === 'asc'
            ? `Sắp theo ${label}, giảm dần`
            : active
              ? 'Bỏ sắp xếp, trở về thứ tự bạn tự đặt'
              : `Sắp theo ${label}, tăng dần`
        }
        onClick={() => onSort(col)}
      >
        {label}
        {active && <span className="item-th-arrow">{sort.dir === 'asc' ? '▲' : '▼'}</span>}
      </button>
    </th>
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

/** Icon thật của mục — kể cả khi mục đó là Két sắt, icon không đổi. Cảm giác
 *  "đây là két" đến từ khung bao quanh (`.item-card.is-vault` / `.item-row.is-vault`),
 *  không phải từ việc đổi hay phóng to icon. */
function itemIcon(node: AnyNode, size: number) {
  if (node.type === 'folder') return <FolderIcon size={size} />
  return <span className="item-emoji">{getPlugin(node.noteType)?.icon ?? '📄'}</span>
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
      className={`item-card${node.vault ? ' is-vault' : ''}${
        node.vault && !unlocked ? ' is-locked' : ''
      }${dragOver ? ' drag-over' : ''}`}
      onDoubleClick={onOpen}
      onClick={onOpen}
      onContextMenu={onContextMenu}
      {...props}
    >
      <div className="item-card-icon">{itemIcon(node, 34)}</div>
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

  return (
    <tr
      className={`item-row${node.vault ? ' is-vault' : ''}${
        node.vault && !unlocked ? ' is-locked' : ''
      }${dragOver ? ' drag-over' : ''}`}
      onClick={onOpen}
      onContextMenu={onContextMenu}
      {...props}
    >
      <td className="item-row-name">
        {itemIcon(node, 18)}
        <span>{metaName}</span>
      </td>
      <td>{typeLabelOf(node, noteType)}</td>
      <td>{new Date(node.createdAt).toLocaleString('vi-VN')}</td>
      <td>{new Date(node.updatedAt).toLocaleString('vi-VN')}</td>
    </tr>
  )
}
