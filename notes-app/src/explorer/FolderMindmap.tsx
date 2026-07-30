/**
 * Khung nhìn Mindmap của thư mục — chế độ xem thứ ba bên cạnh Lưới và Danh sách.
 *
 * Vẽ CẢ cây con của thư mục đang chọn: gốc là chính thư mục đó, toả ra tới mọi
 * mục bên trong. Khác với lưới/danh sách chỉ hiện đúng một tầng, ở đây người dùng
 * nhìn thấy hình dạng của cả nhánh cùng lúc — đó là lý do duy nhất để có chế độ này.
 *
 * Mọi thao tác trên canvas đều là thao tác THẬT lên cây thư mục: kéo thả lên một
 * mục khác là di chuyển thật (qua `moveNodeWithGate`, có hỏi passphrase khi vượt
 * ranh giới Két sắt), F2 là đổi tên thật, Delete là bỏ vào Thùng rác thật. Vì vậy
 * canvas này KHÔNG dùng chung component với trình soạn thảo note mindmap: bên kia
 * `onChange` ném ra một map mới rồi ghi đè cả JSON, còn ở đây từng thao tác phải đi
 * qua đúng cửa của nó và có quyền bị người dùng huỷ giữa chừng. Phần vẽ vời thì
 * dùng chung thật — cùng `canvasKit`, cùng bộ layout trong `model`, cùng lớp CSS
 * `mm-*` — nên hai bên nhìn và điều khiển giống hệt nhau.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { getState, useAppState } from '../store'
import { listChildren, renameNode, setNodePositions, trashNode } from '../repo'
import { moveNodeWithGate } from '../actions'
import { confirmDialog, requireVaultKey } from '../gate'
import { ROOT_ID, TRASH_ID, type AnyNode } from '../drive/manifest'
import { displayName, displayNoteType } from '../crypto/node'
import { getPlugin } from '../plugins/registry'
import { FolderIcon, VaultIcon } from './VaultIcon'
import {
  computeLayout,
  descendantIds,
  LAYOUT_OPTIONS,
  type LayoutMode,
  type MindMap,
  type MindNode,
} from '../plugins/mindmap/model'
import {
  clamp,
  edgePath,
  fitViewport,
  junctionPoint,
  nodeWidth,
  toWorld as toWorldPoint,
  zoomAt,
  CHILD_DX,
  MAX_SCALE,
  MIN_SCALE,
  NODE_H,
  SIB_DY,
  type Viewport,
} from '../plugins/mindmap/canvasKit'

/** Chỗ chừa trong node cho icon đứng trước tên */
const ICON_W = 24

interface DragState {
  id: string
  startX: number
  startY: number
  origX: number
  origY: number
  /** node đang kéo + toàn bộ cây con của nó — không thả vào chính mình được */
  blocked: Set<string>
  isRoot: boolean
  moved: boolean
  /** danh sách id khi kéo cả nhóm đang chọn (null = kéo một node) */
  group: string[] | null
}

interface PanState {
  startX: number
  startY: number
  origTx: number
  origTy: number
}

interface Built {
  map: MindMap
  byId: Map<string, AnyNode>
  /** Két sắt chưa mở khoá — hiện ra nhưng không bung ruột */
  locked: Set<string>
}

/**
 * Dựng map từ cây thư mục thật.
 *
 * Toạ độ đã lưu (`node.mm`) luôn thắng; mục nào chưa từng được kéo thì lấy chỗ từ
 * bố cục tự động, đã dịch sao cho gốc rơi đúng chỗ gốc đang đứng. Không dịch thì
 * mục mới tạo sẽ nhảy về quanh điểm (0,0) trong khi cả nhánh đang nằm ở tận đâu.
 */
function buildMap(
  rootId: string,
  manifestNodes: Record<string, AnyNode>,
  metaCache: Record<string, { name: string; noteType?: string }>,
  vaultKeys: Record<string, CryptoKey>,
  collapsed: Set<string>,
): Built {
  const byId = new Map<string, AnyNode>()
  const locked = new Set<string>()
  const nodes: MindNode[] = []
  const root = manifestNodes[rootId]
  if (!root) return { map: { nodes: [] }, byId, locked }

  const seen = new Set<string>()
  const walk = (node: AnyNode, parentId: string | null) => {
    if (seen.has(node.id)) return // manifest hỏng thành vòng thì thà thiếu còn hơn treo
    seen.add(node.id)
    byId.set(node.id, node)

    nodes.push({
      id: node.id,
      text: displayName(node, metaCache[node.id]),
      parentId,
      x: 0,
      y: 0,
      collapsed: collapsed.has(node.id) || undefined,
    })

    // Két chưa mở khoá thì dừng ở đây: số lượng và hình dạng cây con cũng là thông tin
    if (node.vault && !vaultKeys[node.id]) {
      locked.add(node.id)
      return
    }
    for (const child of listChildren(node.id)) walk(child, node.id)
  }
  walk(root, null)

  // Bố cục tự động cho những mục chưa có toạ độ riêng
  const auto = computeLayout({ nodes: nodes.map((n) => ({ ...n })) }, 'lr')
  const autoRoot = auto.nodes.find((n) => n.id === rootId)
  const anchor = root.mm ?? { x: 0, y: 0 }
  const dx = anchor.x - (autoRoot?.x ?? 0)
  const dy = anchor.y - (autoRoot?.y ?? 0)
  const autoPos = new Map(auto.nodes.map((n) => [n.id, { x: n.x + dx, y: n.y + dy }]))

  for (const n of nodes) {
    const saved = byId.get(n.id)?.mm
    const fallback = autoPos.get(n.id) ?? { x: 0, y: 0 }
    n.x = saved?.x ?? fallback.x
    n.y = saved?.y ?? fallback.y
  }

  return { map: { nodes }, byId, locked }
}

export function FolderMindmap({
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
  onEmptyContextMenu: (e: React.MouseEvent) => void
  onUnlock: (vaultId: string) => void
  onCreate: (parentId: string) => void
}) {
  const { manifest, metaCache, vaultKeys, showEncrypted } = useAppState()
  const containerRef = useRef<HTMLDivElement>(null)

  const [vp, setVp] = useState<Viewport>({ tx: 0, ty: 0, scale: 1 })
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set())
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [dragId, setDragId] = useState<string | null>(null)
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null)
  const [groupDrag, setGroupDrag] = useState<{ ids: Set<string>; dx: number; dy: number } | null>(
    null,
  )
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [selRect, setSelRect] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(
    null,
  )
  const [spaceHeld, setSpaceHeld] = useState(false)
  const [tool, setTool] = useState<'hand' | 'select'>('hand')
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false)
  const [styleMenuOpen, setStyleMenuOpen] = useState(false)
  const [styleMode, setStyleMode] = useState<'default' | 'minimal'>('default')

  const dragRef = useRef<DragState | null>(null)
  const panRef = useRef<PanState | null>(null)
  const selRef = useRef<{ sx: number; sy: number } | null>(null)
  const refitRef = useRef(false)
  /**
   * Esc vừa huỷ việc soạn tên.
   *
   * Cần một cờ chứ không thể dựa vào `editingId` đã null: gỡ ô input khỏi DOM làm
   * trình duyệt bắn `blur`, mà handler blur giữ closure của lần render TRƯỚC đó —
   * nó vẫn thấy id cũ và vẫn ghi cái tên người dùng vừa bảo là bỏ đi.
   */
  const cancelRenameRef = useRef(false)

  const { map, byId, locked } = useMemo(
    () => buildMap(folderId, manifest.nodes, metaCache, vaultKeys, collapsedIds),
    // showEncrypted không xuất hiện trong thân hàm nhưng listChildren đọc nó từ store:
    // bật/tắt con mắt phải dựng lại map, nếu không Két sắt vừa hiện ra sẽ không có mặt
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [folderId, manifest, metaCache, vaultKeys, collapsedIds, showEncrypted],
  )

  const selectedId = selectedIds.size === 1 ? [...selectedIds][0] : null
  const widthOf = (n: MindNode) => nodeWidth(n.text, ICON_W)

  /**
   * Chỉ mục cha→con và id→node.
   *
   * Trình soạn thảo mindmap quét thẳng mảng cho mỗi lần tra, chấp nhận được vì một
   * note mindmap chỉ có vài chục ý. Ở đây map là CẢ cây con của thư mục, dựng lại
   * sau mỗi lần kéo — quét mảng cho từng cạnh và từng nút thu gọn sẽ thành bậc hai
   * đúng vào lúc người dùng đang giữ chuột.
   */
  const mmById = useMemo(() => new Map(map.nodes.map((n) => [n.id, n])), [map])
  const kidsOf = useMemo(() => {
    const out = new Map<string, MindNode[]>()
    for (const n of map.nodes) {
      if (n.parentId === null) continue
      const list = out.get(n.parentId)
      if (list) list.push(n)
      else out.set(n.parentId, [n])
    }
    return out
  }, [map])
  const kids = (id: string) => kidsOf.get(id) ?? []

  // ----- toạ độ -----
  const posOf = (n: MindNode) => {
    if (dragId === n.id && dragPos) return dragPos
    if (groupDrag && groupDrag.ids.has(n.id)) return { x: n.x + groupDrag.dx, y: n.y + groupDrag.dy }
    return { x: n.x, y: n.y }
  }

  /** Bị ẩn vì có tổ tiên đang thu gọn */
  const hidden = useMemo(() => {
    const set = new Set<string>()
    for (const n of map.nodes) {
      if (!n.collapsed) continue
      const d = descendantIds(map, n.id)
      d.delete(n.id)
      d.forEach((id) => set.add(id))
    }
    return set
  }, [map])

  const junctionOf = (node: MindNode) =>
    junctionPoint(posOf(node), kids(node.id).map(posOf), widthOf(node) / 2, NODE_H / 2)

  const toWorld = (clientX: number, clientY: number) =>
    toWorldPoint(containerRef.current!.getBoundingClientRect(), vp, clientX, clientY)

  const nodeAt = (wx: number, wy: number, exclude: Set<string>): MindNode | null => {
    for (let i = map.nodes.length - 1; i >= 0; i--) {
      const n = map.nodes[i]
      if (exclude.has(n.id) || hidden.has(n.id)) continue
      if (Math.abs(wx - n.x) <= widthOf(n) / 2 && Math.abs(wy - n.y) <= NODE_H / 2) return n
    }
    return null
  }

  // ----- khung nhìn -----
  const fitView = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    const next = fitViewport(
      map.nodes
        .filter((n) => !hidden.has(n.id))
        .map((n) => ({ x: n.x, y: n.y, w: nodeWidth(n.text, ICON_W) })),
      el.clientWidth,
      el.clientHeight,
    )
    if (next) setVp(next)
  }, [map, hidden])

  // Đổi thư mục = đổi hẳn nội dung canvas, nên canh lại khung từ đầu và bỏ vùng chọn
  // cũ. Giữ nguyên khung sẽ để người dùng nhìn vào một vùng trống nào đó trong không
  // gian toạ độ chung; giữ nguyên vùng chọn thì phím Delete nhắm vào thứ đã khuất mắt.
  useEffect(() => {
    setSelectedIds(new Set())
    setEditingId(null)
    const id = requestAnimationFrame(fitView)
    return () => cancelAnimationFrame(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folderId])

  // Sau khi «sắp xếp tự động» ghi toạ độ mới, chờ map dựng lại rồi mới canh khung
  useEffect(() => {
    if (!refitRef.current) return
    refitRef.current = false
    fitView()
  }, [fitView])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const cx = e.clientX - rect.left
      const cy = e.clientY - rect.top
      setVp((v) =>
        zoomAt(v, cx, cy, clamp(v.scale * (e.deltaY < 0 ? 1.1 : 1 / 1.1), MIN_SCALE, MAX_SCALE)),
      )
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const zoomBy = (delta: number) => {
    const el = containerRef.current
    if (!el) return
    const cx = el.clientWidth / 2
    const cy = el.clientHeight / 2
    setVp((v) =>
      zoomAt(v, cx, cy, clamp((Math.round(v.scale * 10) + delta) / 10, MIN_SCALE, MAX_SCALE)),
    )
  }

  const focusCanvas = () => containerRef.current?.focus({ preventScroll: true })

  // ----- thao tác thật lên cây -----
  const openNode = (id: string) => {
    const node = byId.get(id)
    if (!node) return
    if (locked.has(id)) return onUnlock(id)
    if (node.type === 'folder') onOpenFolder(id)
    else onOpenFile(id)
  }

  const startRename = (id: string) => {
    const node = byId.get(id)
    if (!node || id === folderId) return // gốc khung nhìn: đổi tên nó ở cấp trên
    cancelRenameRef.current = false
    setEditingId(id)
    setEditText(displayName(node, metaCache[id]))
  }

  const cancelRename = () => {
    cancelRenameRef.current = true
    setEditingId(null)
    focusCanvas()
  }

  const commitRename = async () => {
    if (cancelRenameRef.current) return
    const id = editingId
    const name = editText.trim()
    setEditingId(null)
    focusCanvas()
    if (!id || !name) return
    const node = byId.get(id)
    if (!node || name === displayName(node, metaCache[id])) return
    // Đổi tên mục trong Két sắt phải mã hoá lại metadata → cần khoá của két đó
    if (!(await requireVaultKey(id, 'Cần passphrase để đổi tên mục đã mã hoá'))) return
    await renameNode(id, name)
  }

  const deleteSelected = async () => {
    const ids = [...selectedIds].filter((id) => id !== folderId && id !== ROOT_ID && id !== TRASH_ID)
    if (ids.length === 0) return
    // Một mục thì bỏ vào Thùng rác thẳng, y như menu chuột phải — thao tác này đảo
    // ngược được. Nhiều mục cùng lúc mới hỏi: một phím Delete quét sạch cả vùng chọn
    // là thứ người dùng khó đoán trước được là mình vừa chọn đúng những gì.
    if (ids.length > 1) {
      const ok = await confirmDialog(
        `Bỏ ${ids.length} mục vào Thùng rác?`,
        'Toàn bộ nội dung bên trong chúng cũng đi theo. Khôi phục lại được từ Thùng rác.',
        { confirmLabel: 'Bỏ vào Thùng rác' },
      )
      if (!ok) return
    }
    for (const id of ids) trashNode(id)
    setSelectedIds(new Set())
  }

  const toggleCollapse = (id: string) => {
    const next = new Set(collapsedIds)
    next.has(id) ? next.delete(id) : next.add(id)
    setCollapsedIds(next)
  }

  /** Sắp lại cả nhánh rồi ghi thẳng toạ độ vào manifest — bố cục là thứ phải giữ lại */
  const applyLayout = (mode: LayoutMode) => {
    setLayoutMenuOpen(false)
    const laid = computeLayout(map, mode, styleMode === 'minimal')
    const root = laid.nodes.find((n) => n.id === folderId)
    const anchor = byId.get(folderId)?.mm ?? { x: 0, y: 0 }
    const dx = anchor.x - (root?.x ?? 0)
    const dy = anchor.y - (root?.y ?? 0)
    refitRef.current = true
    setNodePositions(laid.nodes.map((n) => ({ id: n.id, x: n.x + dx, y: n.y + dy })))
  }

  // ----- kéo node -----
  const onNodePointerDown = (e: ReactPointerEvent, node: MindNode) => {
    if (editingId) return
    e.stopPropagation()
    if (e.button === 2) return // chuột phải để dành cho menu ngữ cảnh

    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      const s = new Set(selectedIds)
      s.has(node.id) ? s.delete(node.id) : s.add(node.id)
      setSelectedIds(s)
      return
    }

    let group: string[] | null = null
    if (selectedIds.size > 1 && selectedIds.has(node.id)) group = [...selectedIds]
    else setSelectedIds(new Set([node.id]))

    containerRef.current?.setPointerCapture(e.pointerId)
    dragRef.current = {
      id: node.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: node.x,
      origY: node.y,
      blocked: descendantIds(map, node.id),
      isRoot: node.id === folderId,
      moved: false,
      group,
    }
    if (group) setGroupDrag({ ids: new Set(group), dx: 0, dy: 0 })
    else {
      setDragId(node.id)
      setDragPos({ x: node.x, y: node.y })
    }
  }

  const onBgPointerDown = (e: ReactPointerEvent) => {
    if (e.button === 2) return
    if (editingId) void commitRename()
    containerRef.current?.setPointerCapture(e.pointerId)
    if (e.button === 1 || spaceHeld || tool === 'hand') {
      panRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origTx: vp.tx,
        origTy: vp.ty,
      }
    } else {
      const w = toWorld(e.clientX, e.clientY)
      selRef.current = { sx: w.x, sy: w.y }
      setSelRect({ x0: w.x, y0: w.y, x1: w.x, y1: w.y })
    }
  }

  const onPointerMove = (e: ReactPointerEvent) => {
    const d = dragRef.current
    if (d) {
      const ddx = (e.clientX - d.startX) / vp.scale
      const ddy = (e.clientY - d.startY) / vp.scale
      if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 4) d.moved = true
      if (d.group) {
        setGroupDrag({ ids: new Set(d.group), dx: ddx, dy: ddy })
      } else {
        setDragPos({ x: d.origX + ddx, y: d.origY + ddy })
        // Gốc khung nhìn không đổi cha được — nó là thư mục đang mở, không phải một
        // mục nằm trong đó, nên chẳng có "thả vào" nào có nghĩa
        if (!d.isRoot) {
          const w = toWorld(e.clientX, e.clientY)
          const hit = nodeAt(w.x, w.y, d.blocked)
          setHoverId(hit ? hit.id : null)
        }
      }
      return
    }

    if (selRef.current) {
      const w = toWorld(e.clientX, e.clientY)
      const r = { x0: selRef.current.sx, y0: selRef.current.sy, x1: w.x, y1: w.y }
      setSelRect(r)
      const minX = Math.min(r.x0, r.x1)
      const maxX = Math.max(r.x0, r.x1)
      const minY = Math.min(r.y0, r.y1)
      const maxY = Math.max(r.y0, r.y1)
      const ids = new Set<string>()
      for (const n of map.nodes) {
        if (hidden.has(n.id)) continue
        if (n.x >= minX && n.x <= maxX && n.y >= minY && n.y <= maxY) ids.add(n.id)
      }
      setSelectedIds(ids)
      return
    }

    const p = panRef.current
    if (p) {
      setVp((v) => ({
        ...v,
        tx: p.origTx + (e.clientX - p.startX),
        ty: p.origTy + (e.clientY - p.startY),
      }))
    }
  }

  const onPointerUp = (e: ReactPointerEvent) => {
    try {
      containerRef.current?.releasePointerCapture(e.pointerId)
    } catch {
      /* con trỏ đã rời canvas trước đó — không có gì phải nhả */
    }

    const d = dragRef.current
    if (d) {
      dragRef.current = null
      if (d.group) {
        const gd = groupDrag
        setGroupDrag(null)
        if (d.moved && gd) {
          setNodePositions(
            map.nodes
              .filter((n) => gd.ids.has(n.id))
              .map((n) => ({ id: n.id, x: n.x + gd.dx, y: n.y + gd.dy })),
          )
        }
        return
      }

      const pos = dragPos
      const hover = hoverId
      setDragId(null)
      setDragPos(null)
      setHoverId(null)
      if (!d.moved) return

      const node = byId.get(d.id)
      const parent = hover ? mmById.get(hover) : undefined
      const reparent =
        hover && parent && !d.isRoot && node && hover !== node.parentId && !d.blocked.has(hover)

      if (!reparent) {
        if (pos) setNodePositions([{ id: d.id, x: pos.x, y: pos.y }])
        return
      }

      // Thả lên một mục khác = di chuyển THẬT, và có thể bị huỷ ở hộp thoại passphrase.
      // Nên chờ xem cha có đổi thật không rồi mới quyết toạ độ: đổi được thì xếp mục
      // vào hàng dưới các anh em mới (thả đúng lên cha thì nó đang nằm đè lên cha),
      // huỷ giữa chừng thì để yên nó ở chỗ vừa thả — nhảy ngược về chỗ cũ sẽ trông
      // như thao tác kéo không ăn, trong khi thứ thất bại là việc di chuyển.
      const sibs = kids(hover)
      const tx = sibs.length
        ? sibs.reduce((s, k) => s + k.x, 0) / sibs.length
        : parent.x + CHILD_DX
      const ty = sibs.length ? Math.max(...sibs.map((k) => k.y)) + SIB_DY : parent.y
      const dx = tx - d.origX
      const dy = ty - d.origY
      // Cả cây con đi theo, giữ nguyên hình dạng tương đối của nhánh
      const shifted = map.nodes
        .filter((n) => d.blocked.has(n.id))
        .map((n) => ({ id: n.id, x: n.x + dx, y: n.y + dy }))

      void (async () => {
        await moveNodeWithGate(d.id, hover)
        if (getState().manifest.nodes[d.id]?.parentId === hover) setNodePositions(shifted)
        else if (pos) setNodePositions([{ id: d.id, x: pos.x, y: pos.y }])
      })()
      return
    }

    if (selRef.current) {
      const w = toWorld(e.clientX, e.clientY)
      const moved =
        Math.abs(w.x - selRef.current.sx) > 3 / vp.scale ||
        Math.abs(w.y - selRef.current.sy) > 3 / vp.scale
      selRef.current = null
      setSelRect(null)
      if (!moved) setSelectedIds(new Set())
      return
    }
    panRef.current = null
  }

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (editingId) return
    if (e.key === ' ') {
      e.preventDefault()
      setSpaceHeld(true)
      return
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.size) {
      e.preventDefault()
      void deleteSelected()
      return
    }
    if (!selectedId) return
    if (e.key === 'Tab') {
      e.preventDefault()
      onCreate(selectedId) // mục mới nằm BÊN TRONG mục đang chọn (file cũng làm cha được)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const parentId = byId.get(selectedId)?.parentId
      onCreate(selectedId === folderId ? folderId : (parentId ?? folderId))
    } else if (e.key === 'F2') {
      e.preventDefault()
      startRename(selectedId)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setSelectedIds(new Set())
    }
  }

  const onKeyUp = (e: ReactKeyboardEvent) => {
    if (e.key === ' ') setSpaceHeld(false)
  }

  // ----- render -----
  const selNode = selectedId ? mmById.get(selectedId) : undefined
  const showAdd = selNode && editingId !== selNode.id && dragId !== selNode.id
  const CHILD_OFF = 74
  const selW = selNode ? widthOf(selNode) : 0
  const childAdd = selNode ? { x: selNode.x + selW / 2 + CHILD_OFF, y: selNode.y } : null

  return (
    <div className="mm-canvas-wrap">
      <div className="mm-tools ed-bar">
        <div className="mm-mode-group">
          <button
            className={`mm-tool mm-icon${tool === 'hand' ? ' active' : ''}`}
            title="Chế độ bàn tay — kéo nền để di chuyển khung"
            aria-pressed={tool === 'hand'}
            onClick={() => setTool('hand')}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2" />
              <path d="M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2" />
              <path d="M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8" />
              <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-6-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
            </svg>
          </button>
          <button
            className={`mm-tool mm-icon${tool === 'select' ? ' active' : ''}`}
            title="Chế độ chọn — kéo nền để chọn nhiều mục"
            aria-pressed={tool === 'select'}
            onClick={() => setTool('select')}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="4 3"
            >
              <rect x="3" y="3" width="18" height="18" rx="2" />
            </svg>
          </button>
        </div>

        <div className="mm-menu-wrap">
          <button className="mm-tool" onClick={() => setLayoutMenuOpen((v) => !v)}>
            ⌗ Sắp xếp tự động ▾
          </button>
          {layoutMenuOpen && (
            <>
              <div className="mm-menu-overlay" onClick={() => setLayoutMenuOpen(false)} />
              <div className="mm-menu">
                {LAYOUT_OPTIONS.map((opt) => (
                  <button
                    key={opt.mode}
                    className="mm-menu-item"
                    onClick={() => applyLayout(opt.mode)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="mm-menu-wrap">
          <button className="mm-tool" onClick={() => setStyleMenuOpen((v) => !v)}>
            🎨 Kiểu trình bày ▾
          </button>
          {styleMenuOpen && (
            <>
              <div className="mm-menu-overlay" onClick={() => setStyleMenuOpen(false)} />
              <div className="mm-menu">
                {(
                  [
                    ['default', 'Mặc định'],
                    ['minimal', 'Tối giản'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    className={`mm-menu-item${styleMode === mode ? ' active' : ''}`}
                    onClick={() => {
                      setStyleMode(mode)
                      setStyleMenuOpen(false)
                    }}
                  >
                    {styleMode === mode ? '✓ ' : ''}
                    {label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="mm-zoom-group">
          <button className="mm-tool" title="Vừa khung / căn giữa" onClick={fitView}>
            ⤢
          </button>
          <button className="mm-tool" title="Phóng to (+10%)" onClick={() => zoomBy(1)}>
            ＋
          </button>
          <span className="mm-zoom">{Math.round(vp.scale * 100)}%</span>
          <button className="mm-tool" title="Thu nhỏ (−10%)" onClick={() => zoomBy(-1)}>
            －
          </button>
        </div>
      </div>

      <div
        ref={containerRef}
        className={`mm-canvas${styleMode === 'minimal' ? ' mm-minimal' : ''}${
          spaceHeld || tool === 'hand' ? ' mm-pan' : ''
        }`}
        tabIndex={0}
        onPointerDown={onBgPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onContextMenu={onEmptyContextMenu}
      >
        <div
          className="mm-world"
          style={{ transform: `translate(${vp.tx}px, ${vp.ty}px) scale(${vp.scale})` }}
        >
          <svg className="mm-edges" width={1} height={1}>
            <defs>
              <marker
                id="fm-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" className="mm-arrow-head" />
              </marker>
            </defs>
            {map.nodes.map((n) => {
              if (n.parentId === null || hidden.has(n.id)) return null
              const parent = mmById.get(n.parentId)
              if (!parent) return null
              return (
                <path
                  key={n.id}
                  className="mm-edge"
                  d={edgePath(junctionOf(parent), posOf(n))}
                  fill="none"
                />
              )
            })}
            {showAdd && selNode && childAdd && (
              <path
                className="mm-add-connector"
                d={`M ${selNode.x + selW / 2} ${selNode.y} L ${childAdd.x - 15} ${childAdd.y}`}
                markerEnd="url(#fm-arrow)"
                fill="none"
              />
            )}
          </svg>

          {selRect && (
            <div
              className="mm-selrect"
              style={{
                left: Math.min(selRect.x0, selRect.x1),
                top: Math.min(selRect.y0, selRect.y1),
                width: Math.abs(selRect.x1 - selRect.x0),
                height: Math.abs(selRect.y1 - selRect.y0),
              }}
            />
          )}

          {map.nodes.map((n) => {
            if (hidden.has(n.id)) return null
            const node = byId.get(n.id)
            if (!node) return null
            const p = posOf(n)
            const cls = [
              'mm-node',
              'fm-node',
              n.id === folderId ? 'root' : '',
              node.vault ? 'is-vault' : '',
              locked.has(n.id) ? 'is-locked' : '',
              selectedIds.has(n.id) ? 'selected' : '',
              hoverId === n.id ? 'drop-target' : '',
              dragId === n.id ? 'dragging' : '',
            ]
              .filter(Boolean)
              .join(' ')
            return (
              <div
                key={n.id}
                className={cls}
                style={{ left: p.x, top: p.y, width: widthOf(n), height: NODE_H }}
                onPointerDown={(e) => onNodePointerDown(e, n)}
                onDoubleClick={(e) => {
                  e.stopPropagation()
                  openNode(n.id)
                }}
                onContextMenu={(e) => {
                  e.stopPropagation()
                  setSelectedIds(new Set([n.id]))
                  onContextMenu(e, node)
                }}
              >
                {editingId === n.id ? (
                  <input
                    className="mm-node-input"
                    autoFocus
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    onPointerDown={(e) => e.stopPropagation()}
                    onFocus={(e) => e.currentTarget.select()}
                    onBlur={() => void commitRename()}
                    onKeyDown={(e) => {
                      e.stopPropagation()
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        void commitRename()
                      } else if (e.key === 'Escape') {
                        e.preventDefault()
                        cancelRename()
                      }
                    }}
                  />
                ) : (
                  <>
                    <span className="fm-node-icon">{iconOf(node, metaCache[n.id])}</span>
                    <span className="mm-node-label">{n.text}</span>
                  </>
                )}
              </div>
            )
          })}

          {map.nodes.map((n) => {
            if (hidden.has(n.id) || kids(n.id).length === 0) return null
            const j = junctionOf(n)
            const count = descendantIds(map, n.id).size - 1
            return (
              <button
                key={`t-${n.id}`}
                className={`mm-toggle${n.collapsed ? ' collapsed' : ''}`}
                style={{ left: j.x, top: j.y }}
                title={n.collapsed ? `Bung ${count} mục` : 'Thu gọn'}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  toggleCollapse(n.id)
                }}
              >
                <span className="mm-toggle-icon">{n.collapsed ? '＋' : '－'}</span>
              </button>
            )
          })}

          {showAdd && selNode && childAdd && (
            <div
              className="mm-add-wrap"
              style={{ left: childAdd.x, top: childAdd.y }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                onCreate(selNode.id)
              }}
            >
              <span className="mm-add">＋</span>
              <span className="mm-add-label">[Tab] tạo mục bên trong</span>
            </div>
          )}
        </div>

        <div className="mm-help">
          Double-click để mở · kéo mục để đổi chỗ · kéo thả lên mục khác để di chuyển vào trong nó ·
          F2 đổi tên · Delete bỏ vào Thùng rác · chuột phải để xem đủ lệnh
        </div>
      </div>
    </div>
  )
}

/** Icon của mục — cùng quy ước với lưới/danh sách: két nhìn ra bằng khung, không bằng icon */
function iconOf(node: AnyNode, meta: { name: string; noteType?: string } | undefined) {
  if (node.vault) return <VaultIcon size={16} />
  if (node.type === 'folder') return <FolderIcon size={16} />
  return <span className="item-emoji">{getPlugin(displayNoteType(node, meta))?.icon ?? '📄'}</span>
}
