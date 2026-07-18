import { useState } from 'react'
import { useAppState, setState, getState } from '../store'
import { childrenOf, ROOT_ID, type AnyNode } from '../drive/manifest'
import { displayName, displayNoteType } from '../crypto/node'
import { getPlugin } from '../plugins/registry'
import { moveNodeWithGate } from '../actions'
import { VaultIcon, FolderIcon } from './VaultIcon'

/**
 * Sidebar: cây gập/mở được, kéo-thả để di chuyển.
 *
 * Cây chứa CẢ thư mục lẫn file, kiểu Notion — không tách "cây thư mục" khỏi "danh
 * sách file". Hệ quả là một file cũng làm cha được: nút ＋ hiện trên dòng file đang
 * chọn y như trên thư mục, và mục tạo ra nằm bên trong file đó.
 */
export function FolderTree({
  currentFolderId,
  onSelect,
  onOpenFile,
  onContextMenu,
  onCreate,
}: {
  currentFolderId: string
  onSelect: (id: string) => void
  onOpenFile: (id: string) => void
  onContextMenu: (e: React.MouseEvent, node: AnyNode) => void
  /** Bấm nút ＋ trên dòng đang chọn */
  onCreate: (parentId: string) => void
}) {
  return (
    <div className="folder-tree">
      <TreeRow
        id={ROOT_ID}
        depth={0}
        currentFolderId={currentFolderId}
        onSelect={onSelect}
        onOpenFile={onOpenFile}
        onContextMenu={onContextMenu}
        onCreate={onCreate}
      />
    </div>
  )
}

function toggleExpanded(id: string) {
  const set = new Set(getState().expandedFolders)
  set.has(id) ? set.delete(id) : set.add(id)
  setState({ expandedFolders: [...set] })
}

function TreeRow({
  id,
  depth,
  currentFolderId,
  onSelect,
  onOpenFile,
  onContextMenu,
  onCreate,
}: {
  id: string
  depth: number
  currentFolderId: string
  onSelect: (id: string) => void
  onOpenFile: (id: string) => void
  onContextMenu: (e: React.MouseEvent, node: AnyNode) => void
  onCreate: (parentId: string) => void
}) {
  const { manifest, showEncrypted, metaCache, expandedFolders, vaultKeys, openFileId } =
    useAppState()
  const [dragOver, setDragOver] = useState(false)
  const node = manifest.nodes[id]
  if (!node) return null

  const isFile = node.type === 'file'

  // Két chưa mở thì không lộ cả cấu trúc bên trong — số lượng và hình dạng cây
  // con cũng là thông tin
  const locked = !!node.vault && !vaultKeys[id]

  const children = locked
    ? []
    : childrenOf(manifest, id)
        .filter((n) => showEncrypted || !n.vault)
        .sort((a, b) => {
          // Thư mục lên trước, để cây không bị file dài chen ngang các nhánh
          if (a.type !== b.type) return a.type === 'folder' ? -1 : 1
          return displayName(a, metaCache[a.id]).localeCompare(
            displayName(b, metaCache[b.id]),
            'vi',
          )
        })

  const isOpen = expandedFolders.includes(id) && !locked
  // File "được chọn" nghĩa là đang mở trong trình soạn thảo, không phải là thư mục
  // hiện hành — hai khái niệm khác nhau nên không thể dùng chung một biến
  const isSelected = isFile ? openFileId === id : currentFolderId === id && !openFileId
  const label = id === ROOT_ID ? 'PolyNote' : displayName(node, metaCache[id])

  const icon = node.vault ? (
    <VaultIcon size={16} open={!locked} />
  ) : isFile ? (
    <span className="tree-emoji">
      {getPlugin(displayNoteType(node, metaCache[id]))?.icon ?? '📄'}
    </span>
  ) : (
    <FolderIcon size={16} />
  )

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragOver(false)
    const draggedId = e.dataTransfer.getData('text/polynote-node')
    if (!draggedId) return
    await moveNodeWithGate(draggedId, id)
  }

  return (
    <div className="tree-branch">
      <div
        className={`tree-row${isSelected ? ' selected' : ''}${dragOver ? ' drag-over' : ''}`}
        style={{ paddingLeft: 6 + depth * 14 }}
        onClick={() => (isFile ? onOpenFile(id) : onSelect(id))}
        onContextMenu={(e) => onContextMenu(e, node)}
        draggable={id !== ROOT_ID}
        onDragStart={(e) => e.dataTransfer.setData('text/polynote-node', id)}
        onDragOver={(e) => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => void handleDrop(e)}
      >
        <button
          className={`tree-caret${children.length ? '' : ' invisible'}${isOpen ? ' open' : ''}`}
          onClick={(e) => {
            e.stopPropagation()
            toggleExpanded(id)
          }}
          tabIndex={-1}
        >
          ›
        </button>
        {icon}
        <span className="tree-label">{label}</span>

        {/* Chỉ dòng đang chọn mới có nút ＋, sát mép phải sidebar */}
        {isSelected && !locked && (
          <button
            className="tree-add"
            title={isFile ? 'Tạo mục con bên trong file này' : 'Tạo mới trong thư mục này'}
            onClick={(e) => {
              e.stopPropagation()
              onCreate(id)
            }}
          >
            ＋
          </button>
        )}
      </div>
      {isOpen &&
        children.map((child) => (
          <TreeRow
            key={child.id}
            id={child.id}
            depth={depth + 1}
            currentFolderId={currentFolderId}
            onSelect={onSelect}
            onOpenFile={onOpenFile}
            onContextMenu={onContextMenu}
            onCreate={onCreate}
          />
        ))}
    </div>
  )
}
