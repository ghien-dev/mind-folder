import { useEffect, useMemo, useRef, useState } from 'react'
import { useAppState, setState, getState } from '../store'
import {
  childrenOf,
  orderedChildren,
  compareOrder,
  trashRoots,
  visibleUnderVaults,
  inTrash,
  ROOT_ID,
  TRASH_ID,
  type AnyNode,
  type Manifest,
} from '../drive/manifest'
import { displayName, displayNoteType } from '../crypto/node'
import { getPlugin } from '../plugins/registry'
import { moveNodeWithGate } from '../actions'
import { trashNode, renameNode } from '../repo'
import { requireVaultKey } from '../gate'
import { FolderIcon, TrashIcon } from './VaultIcon'

/**
 * Bỏ dấu tiếng Việt để "ghi chu" tìm được "Ghi chú".
 *
 * Dải dấu tổ hợp viết bằng escape U+0300..U+036F chứ không dán ký tự thật vào
 * source: chúng vô hình trong hầu hết trình soạn thảo, một lần lưu sai bảng mã là
 * hàm này âm thầm ngừng bỏ dấu mà không ai nhìn ra.
 */
const COMBINING = new RegExp('[\\u0300-\\u036f]', 'g')

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(COMBINING, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
}

/**
 * Mọi thứ cần để quyết định cây hiện ra thế nào.
 *
 * Gom vào một chỗ vì phím mũi tên và phần render PHẢI đồng ý với nhau từng dòng
 * một: nếu hai bên tự tính lấy danh sách con, chỉ cần lệch một bộ lọc là mũi tên
 * xuống lại nhảy tới một dòng không có trên màn hình.
 */
interface TreeCtx {
  manifest: Manifest
  metaCache: Record<string, { name: string; noteType?: string }>
  showEncrypted: boolean
  vaultKeys: Record<string, CryptoKey>
  expandedFolders: string[]
  /** Khi đang tìm kiếm: chỉ những id này được hiện. null = hiện cả cây */
  visibleIds: Set<string> | null
}

/** Két chưa mở thì không lộ cả cấu trúc bên trong — số lượng cây con cũng là thông tin */
function isLocked(ctx: TreeCtx, id: string): boolean {
  const node = ctx.manifest.nodes[id]
  return !!node?.vault && !ctx.vaultKeys[id]
}

function visibleChildren(ctx: TreeCtx, id: string): AnyNode[] {
  // Thùng rác gom mục từ khắp cây nên phải soi từng mục: thứ bị xoá khỏi một két
  // chưa mở không được lộ ra ở đây
  if (id === TRASH_ID) {
    return trashRoots(ctx.manifest).filter((n) =>
      visibleUnderVaults(ctx.manifest, n.id, ctx.showEncrypted, ctx.vaultKeys),
    )
  }

  if (isLocked(ctx, id)) return []

  // Bên trong Thùng rác, nhánh phải hiện ĐÚNG như lúc chưa xoá. Xoá một mục con rồi
  // xoá tiếp cha nó: mục con không còn là gốc nhánh trong thùng, nên nếu ở đây cũng
  // lọc nó đi thì nó bốc hơi khỏi giao diện — không ở ngoài cây, cũng không trong thùng.
  const keepTrashed = inTrash(ctx.manifest, id)

  return childrenOf(ctx.manifest, id)
    .filter((n) => keepTrashed || n.deletedAt === undefined)
    .filter((n) => ctx.showEncrypted || !n.vault)
    .filter((n) => !ctx.visibleIds || ctx.visibleIds.has(n.id))
    .sort(compareOrder)
}

/**
 * Đang bung hay không. Khi tìm kiếm thì đường tới kết quả luôn mở sẵn — bắt người
 * dùng tự bung từng cấp để thấy thứ họ vừa tìm là vô nghĩa.
 */
function isExpanded(ctx: TreeCtx, id: string): boolean {
  return (ctx.visibleIds ? true : ctx.expandedFolders.includes(id)) && !isLocked(ctx, id)
}

/** Danh sách id theo đúng thứ tự các dòng đang hiện — cơ sở cho phím lên/xuống */
function flatten(ctx: TreeCtx, id: string = ROOT_ID, out: string[] = []): string[] {
  if (ctx.visibleIds && !ctx.visibleIds.has(id)) return out
  if (!ctx.manifest.nodes[id]) return out
  out.push(id)
  if (isExpanded(ctx, id)) {
    for (const child of visibleChildren(ctx, id)) flatten(ctx, child.id, out)
  }
  return out
}

function setExpanded(id: string, open: boolean) {
  const set = new Set(getState().expandedFolders)
  open ? set.add(id) : set.delete(id)
  setState({ expandedFolders: [...set] })
}

function toggleExpanded(id: string) {
  const set = new Set(getState().expandedFolders)
  set.has(id) ? set.delete(id) : set.add(id)
  setState({ expandedFolders: [...set] })
}

/**
 * Sidebar: cây gập/mở được, kéo-thả để di chuyển, đi lại được bằng bàn phím.
 *
 * Cây chứa CẢ thư mục lẫn file, kiểu Notion — không tách "cây thư mục" khỏi "danh
 * sách file". Hệ quả là một file cũng làm cha được: nút ＋ hiện trên dòng file đang
 * chọn y như trên thư mục, và mục tạo ra nằm bên trong file đó.
 */
export function FolderTree({
  currentFolderId,
  search,
  onSelect,
  onOpenFile,
  onContextMenu,
  onCreate,
}: {
  currentFolderId: string
  /** Chuỗi tìm kiếm đã xác nhận (Enter / bấm kính lúp). Rỗng = hiện cả cây. */
  search: string
  onSelect: (id: string) => void
  onOpenFile: (id: string) => void
  onContextMenu: (e: React.MouseEvent, node: AnyNode) => void
  /**
   * Mở hộp "Tạo mới" bên trong `parentId`. `afterId` có giá trị nghĩa là mục mới
   * phải nằm NGAY DƯỚI mục đó thay vì rơi xuống cuối danh sách.
   */
  onCreate: (parentId: string, afterId?: string) => void
}) {
  const {
    manifest,
    metaCache,
    showEncrypted,
    vaultKeys,
    expandedFolders,
    openFileId,
    focusedNodeId,
    treeFocusNonce,
  } = useAppState()
  const containerRef = useRef<HTMLDivElement>(null)
  /**
   * Dòng vừa từ chối một phím tạo mới, kèm số lần — bấm liên tiếp phải rung lại từ
   * đầu, nên riêng cái id thôi là không đủ để nhận ra "lại bấm lần nữa".
   */
  const [reject, setReject] = useState<{ id: string; n: number } | null>(null)

  const setFocusedId = (id: string) => setState({ focusedNodeId: id })

  // Ai đó (đóng hộp thoại, vừa tạo xong một mục) yêu cầu trả phím về cây
  useEffect(() => {
    if (treeFocusNonce > 0) containerRef.current?.focus()
  }, [treeFocusNonce])

  /**
   * Tập node được phép hiện khi đang tìm kiếm: các mục khớp tên CỘNG toàn bộ tổ
   * tiên của chúng — bỏ tổ tiên đi thì kết quả treo lơ lửng, không biết nằm ở đâu.
   */
  const visibleIds = useMemo(() => {
    const q = normalize(search.trim())
    if (!q) return null

    const set = new Set<string>([ROOT_ID])
    for (const node of Object.values(manifest.nodes)) {
      if (node.id === ROOT_ID || node.id === TRASH_ID) continue
      // Tìm kiếm chỉ chạy trên cây đang sống. Mục trong Thùng rác mà lọt vào kết quả
      // sẽ hiện lại ở CHỖ CŨ của nó — đúng nơi người dùng vừa bảo là bỏ nó đi.
      if (inTrash(manifest, node.id)) continue
      const label = displayName(node, metaCache[node.id])
      if (!label || !normalize(label).includes(q)) continue
      if (!visibleUnderVaults(manifest, node.id, showEncrypted, vaultKeys)) continue

      let cur: AnyNode | undefined = node
      const seen = new Set<string>()
      while (cur && !seen.has(cur.id)) {
        seen.add(cur.id)
        set.add(cur.id)
        cur = cur.parentId ? manifest.nodes[cur.parentId] : undefined
      }
    }
    return set
  }, [search, manifest, metaCache, showEncrypted, vaultKeys])

  const ctx = useMemo<TreeCtx>(
    () => ({ manifest, metaCache, showEncrypted, vaultKeys, expandedFolders, visibleIds }),
    [manifest, metaCache, showEncrypted, vaultKeys, expandedFolders, visibleIds],
  )
  // Thùng rác là gốc thứ hai, đứng ngang hàng với TreeNotes. Lúc đang tìm kiếm thì
  // ẩn nó đi: tìm kiếm chạy trên cây đang sống, để lại một thùng rác rỗng chỉ gây rối.
  const order = useMemo(
    () => (visibleIds ? flatten(ctx, ROOT_ID) : [...flatten(ctx, ROOT_ID), ...flatten(ctx, TRASH_ID)]),
    [ctx, visibleIds],
  )

  // Chưa bấm vào đâu thì phím bắt đầu từ mục đang chọn; mục đó biến mất (bị lọc,
  // hoặc nằm trong két vừa đóng) thì rơi về gốc thay vì kẹt ở một id không tồn tại
  const fallback = openFileId ?? currentFolderId
  const activeId =
    focusedNodeId && order.includes(focusedNodeId)
      ? focusedNodeId
      : order.includes(fallback)
        ? fallback
        : ROOT_ID

  const noResults = !!visibleIds && visibleIds.size <= 1

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const node = manifest.nodes[activeId]
    if (!node) return
    const idx = order.indexOf(activeId)
    const kids = visibleChildren(ctx, activeId)
    const open = isExpanded(ctx, activeId)

    /** Y hệt bấm chuột vào dòng đó */
    const activate = () => (node.type === 'file' ? onOpenFile(activeId) : onSelect(activeId))

    /**
     * Thùng rác và mọi thứ bên trong nó không nhận mục mới: tạo một ghi chú vào chỗ
     * vừa xoá là vô nghĩa, mà nó còn lập tức biến thành thứ "đã xoá" dù chưa hề sống.
     * Trả lời bằng một cái rung thay vì im lặng — im lặng thì người dùng chỉ nghĩ là
     * phím hỏng và bấm thêm mấy lần nữa.
     */
    const rejectHere = () => setReject({ id: activeId, n: (reject?.n ?? 0) + 1 })
    const readOnly = activeId === TRASH_ID || inTrash(manifest, activeId)

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        if (idx >= 0 && idx < order.length - 1) setFocusedId(order[idx + 1])
        break

      case 'ArrowUp':
        e.preventDefault()
        if (idx > 0) setFocusedId(order[idx - 1])
        break

      case 'ArrowRight':
        e.preventDefault()
        // Chưa bung mà có con thì bung ra. Ngoài ra — đã bung sẵn, hoặc là mục
        // không có con — thì không còn gì để "mở" nữa, nên coi như bấm vào nó.
        if (kids.length && !open) setExpanded(activeId, true)
        else activate()
        break

      case 'ArrowLeft':
        e.preventDefault()
        // Đang bung thì thu lại; đã thu (hoặc là lá) thì lùi về mục cha
        if (kids.length && open) setExpanded(activeId, false)
        else if (node.parentId) setFocusedId(node.parentId)
        break

      case 'Tab':
        // Shift+Tab KHÔNG bị nuốt: nhận Tab làm phím tạo mục con nghĩa là nhốt con
        // trỏ bàn phím trong cây, nên phải chừa đúng một lối đi ngược ra ngoài.
        if (e.shiftKey) return
        e.preventDefault()
        if (readOnly) rejectHere()
        // Mục con nối vào CUỐI danh sách con hiện có
        else onCreate(activeId)
        break

      case 'Escape':
        // Lối thoát thứ hai: trả phím lại cho trang
        containerRef.current?.blur()
        break

      case 'Enter':
        e.preventDefault()
        // Cùng cấp = tạo trong cha của nó, chèn NGAY DƯỚI mục đang đứng. Gốc không
        // có cha nên rơi về "tạo bên trong gốc".
        if (readOnly) rejectHere()
        else if (node.parentId) onCreate(node.parentId, activeId)
        else onCreate(ROOT_ID)
        break

      case ' ':
        e.preventDefault()
        activate()
        break
    }
  }

  /** Bấm chuột cũng là trao phím cho cây, nếu không mũi tên sẽ cuộn trang */
  const takeFocus = (id: string) => {
    setFocusedId(id)
    containerRef.current?.focus()
  }

  return (
    <div
      className="folder-tree"
      ref={containerRef}
      tabIndex={0}
      role="tree"
      onKeyDown={handleKeyDown}
    >
      <TreeRow
        id={ROOT_ID}
        depth={0}
        ctx={ctx}
        currentFolderId={currentFolderId}
        focusedId={activeId}
        reject={reject}
        onFocusRow={takeFocus}
        onSelect={onSelect}
        onOpenFile={onOpenFile}
        onContextMenu={onContextMenu}
        onCreate={onCreate}
      />
      {!visibleIds && (
        <TreeRow
          id={TRASH_ID}
          depth={0}
          ctx={ctx}
          currentFolderId={currentFolderId}
          focusedId={activeId}
          reject={reject}
          onFocusRow={takeFocus}
          onSelect={onSelect}
          onOpenFile={onOpenFile}
          onContextMenu={onContextMenu}
          onCreate={onCreate}
        />
      )}
      {noResults && <p className="tree-empty">Không tìm thấy mục nào khớp «{search}»</p>}
    </div>
  )
}

function TreeRow({
  id,
  depth,
  ctx,
  currentFolderId,
  focusedId,
  reject,
  onFocusRow,
  onSelect,
  onOpenFile,
  onContextMenu,
  onCreate,
}: {
  id: string
  depth: number
  ctx: TreeCtx
  currentFolderId: string
  focusedId: string
  /** Dòng vừa từ chối phím tạo mới; `n` tăng mỗi lần bấm để rung lại từ đầu */
  reject: { id: string; n: number } | null
  onFocusRow: (id: string) => void
  onSelect: (id: string) => void
  onOpenFile: (id: string) => void
  onContextMenu: (e: React.MouseEvent, node: AnyNode) => void
  onCreate: (parentId: string) => void
}) {
  const { openFileId } = useAppState()
  /**
   * Thả vào đâu: mép trên/dưới là chèn thành anh em, giữa dòng là bỏ vào bên trong.
   *
   * Chia theo chiều dọc con trỏ chứ không thêm ô thả riêng giữa các dòng: ô thả rời
   * chỉ cao vài pixel nên rất khó trúng, mà cây thì thụt lề sâu dần.
   */
  const [dropZone, setDropZone] = useState<'before' | 'into' | 'after' | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  const node = ctx.manifest.nodes[id]

  const isFocused = focusedId === id

  // Đi bằng bàn phím tới một dòng nằm ngoài tầm nhìn thì phải kéo nó vào
  useEffect(() => {
    if (isFocused) rowRef.current?.scrollIntoView({ block: 'nearest' })
  }, [isFocused])

  /**
   * Rung một cái để nói "chỗ này không thêm được".
   *
   * Gắn lớp thẳng vào DOM chứ không qua state: bấm phím lần hai khi lớp `reject` vẫn
   * còn nguyên thì React chẳng thấy gì đổi, animation cứ thế chạy tiếp lần cũ. Xoá
   * lớp → ép trình duyệt tính lại layout → gắn lại là cách duy nhất khởi động lại nó.
   */
  const rejectNonce = reject?.id === id ? reject.n : 0
  useEffect(() => {
    const el = rowRef.current
    if (!el || rejectNonce === 0) return
    el.classList.remove('reject')
    void el.offsetWidth
    el.classList.add('reject')
    const timer = setTimeout(() => el.classList.remove('reject'), 450)
    return () => clearTimeout(timer)
  }, [rejectNonce])

  if (!node) return null
  if (ctx.visibleIds && !ctx.visibleIds.has(id)) return null

  const isFile = node.type === 'file'
  const isRoot = id === ROOT_ID
  const isTrash = id === TRASH_ID
  /** Nằm TRONG thùng rác — kéo đi chỗ khác lúc này chỉ gây rối */
  const trashed = !isTrash && inTrash(ctx.manifest, id)
  const locked = isLocked(ctx, id)
  const children = visibleChildren(ctx, id)
  const isOpen = isExpanded(ctx, id)

  // File "được chọn" nghĩa là đang mở trong trình soạn thảo, không phải là thư mục
  // hiện hành — hai khái niệm khác nhau nên không thể dùng chung một biến
  const isSelected = isFile ? openFileId === id : currentFolderId === id && !openFileId
  const label = isRoot ? 'TreeNotes' : displayName(node, ctx.metaCache[id])
  /** Gốc, Thùng rác, và mục đang nằm trong Thùng rác thì không cho đổi tên — khớp
   *  đúng những gì "Đổi tên" trong menu chuột phải đã loại trừ */
  const canRename = !isRoot && !isTrash && !trashed

  const doRename = async (newName: string) => {
    setRenaming(null)
    if (!(await requireVaultKey(id, 'Cần passphrase để đổi tên mục đã mã hoá'))) return
    await renameNode(id, newName)
  }

  // Icon THẬT của mục (thư mục hoặc file), kể cả khi mục đó là Két sắt — cùng
  // hình, cùng cỡ với mục thường. Cảm giác "đây là két" đến từ khung bao quanh
  // (.tree-branch.is-vault), không phải từ việc đổi icon.
  const icon = isTrash ? (
    <TrashIcon size={16} />
  ) : isFile ? (
    <span className="tree-emoji">
      {getPlugin(displayNoteType(node, ctx.metaCache[id]))?.icon ?? '📄'}
    </span>
  ) : (
    <FolderIcon size={16} />
  )

  /** Gốc và Thùng rác không có anh em nên chỉ nhận "thả vào trong" */
  const zoneAt = (e: React.DragEvent): 'before' | 'into' | 'after' => {
    if (isRoot || isTrash) return 'into'
    const r = e.currentTarget.getBoundingClientRect()
    const y = e.clientY - r.top
    if (y < r.height * 0.3) return 'before'
    if (y > r.height * 0.7) return 'after'
    return 'into'
  }

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const zone = dropZone ?? zoneAt(e)
    setDropZone(null)
    const draggedId = e.dataTransfer.getData('text/polynote-node')
    if (!draggedId || draggedId === id) return

    // Thả vào một nhánh đang nằm trong Thùng rác thì mục đó biến mất khỏi cây sống mà
    // cũng không thành mục trong thùng — nó bị chôn theo nhánh, và khôi phục nhánh sẽ
    // lôi nó về một chỗ nó chưa bao giờ ở. Chặn ngay từ đây.
    if (trashed) return

    // Thả lên Thùng rác = xoá. Chỉ đánh dấu, không dời node đi đâu cả — dời một mục
    // ra khỏi Két sắt sẽ khiến nội dung của nó bị ghi lại dạng rõ lên Drive.
    if (isTrash) {
      trashNode(draggedId)
      return
    }

    if (zone === 'into') {
      // Thả thẳng lên một node = muốn cho vào làm con của nó
      await moveNodeWithGate(draggedId, id)
      return
    }

    // Thả vào khe = thành anh em của node này, ngay trên hoặc ngay dưới nó.
    //
    // Chỉ số phải tính trên danh sách ĐẦY ĐỦ, không phải danh sách đang hiện: khi
    // con mắt đang tắt hoặc đang tìm kiếm thì vài anh em bị lọc khỏi màn hình, mà
    // applyPosition lại chèn vào danh sách đầy đủ — lấy chỉ số của bản đã lọc sẽ
    // làm mục rơi lệch đúng bằng số anh em đang bị giấu.
    const parentId = node.parentId ?? ROOT_ID
    const sibs = orderedChildren(ctx.manifest, parentId)
    let index = sibs.findIndex((n) => n.id === id) + (zone === 'after' ? 1 : 0)
    // Kéo xuống trong cùng một danh sách: mục đang kéo sẽ bị nhấc ra trước khi chèn,
    // nên mọi vị trí phía sau nó tụt lại một bậc
    const from = sibs.findIndex((n) => n.id === draggedId)
    if (from >= 0 && from < index) index--
    await moveNodeWithGate(draggedId, parentId, index)
  }

  return (
    // Khung bao đặt ở .tree-branch chứ không ở .tree-row: nhánh đã chứa sẵn cả dòng
    // lẫn các dòng con, nên khung tự nở ra ôm hết mục con khi bung mà không cần đo đạc
    // hay tính chiều cao gì cả.
    <div
      className={`tree-branch${node.vault ? ' is-vault' : ''}${
        node.vault && isOpen ? ' is-open' : ''
      }${node.vault && locked ? ' is-locked' : ''}`}
    >
      <div
        ref={rowRef}
        className={`tree-row${isSelected ? ' selected' : ''}${isFocused ? ' focused' : ''}${
          isRoot ? ' is-root' : ''
        }${dropZone ? ` drop-${dropZone}` : ''}`}
        style={{ paddingLeft: 6 + depth * 14 }}
        role="treeitem"
        aria-expanded={children.length ? isOpen : undefined}
        onClick={() => {
          onFocusRow(id)
          isFile ? onOpenFile(id) : onSelect(id)
        }}
        onDoubleClick={(e) => {
          if (!canRename) return
          e.stopPropagation()
          onFocusRow(id)
          setRenaming(label)
        }}
        onContextMenu={(e) => onContextMenu(e, node)}
        draggable={!isRoot && !isTrash && !trashed}
        onDragStart={(e) => e.dataTransfer.setData('text/polynote-node', id)}
        onDragOver={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (trashed) return
          setDropZone(zoneAt(e))
        }}
        onDragLeave={(e) => {
          // dragleave nổi bọt lên cả khi con trỏ chỉ đi từ dòng sang một phần tử
          // CON của nó (mũi tên gập, nhãn). Xoá vạch lúc đó là nhấp nháy vô cớ —
          // chỉ xoá khi con trỏ thật sự rời khỏi dòng.
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
          setDropZone(null)
        }}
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
        {renaming !== null ? (
          <input
            className="tree-label-input"
            autoFocus
            value={renaming}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setRenaming(e.target.value)}
            onBlur={() => void doRename(renaming)}
            onKeyDown={(e) => {
              // Chặn nổi bọt lên .folder-tree: nó có phím tắt riêng (mũi tên, Tab,
              // Enter, Space...) sẽ cướp mất thao tác gõ chữ bình thường trong ô này
              e.stopPropagation()
              if (e.key === 'Enter') void doRename(renaming)
              if (e.key === 'Escape') setRenaming(null)
            }}
          />
        ) : (
          <span className="tree-label">{label}</span>
        )}

        {/* Chỉ dòng đang chọn mới có nút ＋, sát mép phải sidebar. Thùng rác và mọi
            thứ bên trong nó thì không — tạo mục mới vào chỗ vừa xoá là vô nghĩa. */}
        {isSelected && !locked && !isTrash && !trashed && (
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
            ctx={ctx}
            currentFolderId={currentFolderId}
            focusedId={focusedId}
            reject={reject}
            onFocusRow={onFocusRow}
            onSelect={onSelect}
            onOpenFile={onOpenFile}
            onContextMenu={onContextMenu}
            onCreate={onCreate}
          />
        ))}
    </div>
  )
}
