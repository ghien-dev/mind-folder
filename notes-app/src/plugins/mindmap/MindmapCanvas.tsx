import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import {
  childrenOf,
  computeLayout,
  descendantIds,
  LAYOUT_OPTIONS,
  type LayoutMode,
  type MindMap,
  type MindNode,
} from './model'

const NODE_H = 40
const CHILD_DX = 200
const SIB_DY = 58
const MIN_SCALE = 0.3
const MAX_SCALE = 2.5
const NODE_FONT = "600 14px -apple-system, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif"

const uid = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2)

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const clone = (map: MindMap): MindMap => ({ nodes: map.nodes.map((n) => ({ ...n })) })

// Đo bề rộng node theo nội dung (dùng chung 1 canvas 2d)
let measureCtx: CanvasRenderingContext2D | null = null
function nodeWidth(text: string): number {
  if (!measureCtx) {
    measureCtx = document.createElement('canvas').getContext('2d')
    if (measureCtx) measureCtx.font = NODE_FONT
  }
  const w = measureCtx ? measureCtx.measureText(text || ' ').width : (text || ' ').length * 8
  return clamp(Math.round(w) + 44, 76, 300)
}

interface Viewport {
  tx: number
  ty: number
  scale: number
}

interface DragState {
  id: string
  startX: number
  startY: number
  origX: number
  origY: number
  blocked: Set<string>
  isRoot: boolean
  moved: boolean
  /** danh sách id khi kéo nhiều node cùng lúc (null = kéo 1 node) */
  group: string[] | null
}

interface PanState {
  startX: number
  startY: number
  origTx: number
  origTy: number
  moved: boolean
}

export function MindmapCanvas({
  map,
  onChange,
  trailing,
}: {
  map: MindMap
  onChange: (map: MindMap) => void
  /** Nút dùng chung của trình soạn thảo, nối vào mép phải thanh công cụ canvas */
  trailing?: ReactNode
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [vp, setVp] = useState<Viewport>({ tx: 0, ty: 0, scale: 1 })
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  // Node vừa được tạo và đang soạn lần đầu (Esc sẽ xoá nó).
  const [draftId, setDraftId] = useState<string | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null)
  const [groupDrag, setGroupDrag] = useState<{ ids: Set<string>; dx: number; dy: number } | null>(null)
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [selRect, setSelRect] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const [spaceHeld, setSpaceHeld] = useState(false)
  // Chế độ chuột: 'hand' = kéo để di chuyển khung, 'select' = kéo để chọn node.
  const [tool, setTool] = useState<'hand' | 'select'>('hand')
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false)
  const [styleMenuOpen, setStyleMenuOpen] = useState(false)
  const [styleMode, setStyleMode] = useState<'default' | 'minimal'>('default')
  const [lastLayout, setLastLayout] = useState<LayoutMode | null>(null)

  // Chọn đơn (đúng 1 node) để hiện nút +/điều hướng phím; nhiều node → null.
  const selectedId = selectedIds.size === 1 ? [...selectedIds][0] : null
  const selectOne = (id: string | null) => setSelectedIds(id ? new Set([id]) : new Set())

  const dragRef = useRef<DragState | null>(null)
  const panRef = useRef<PanState | null>(null)
  const selRef = useRef<{ sx: number; sy: number } | null>(null)
  const didFit = useRef(false)
  const wasEditing = useRef(false)
  const refitRef = useRef(false)

  // ----- toạ độ -----
  const posOf = (n: MindNode) => {
    if (dragId === n.id && dragPos) return dragPos
    if (groupDrag && groupDrag.ids.has(n.id)) return { x: n.x + groupDrag.dx, y: n.y + groupDrag.dy }
    return { x: n.x, y: n.y }
  }

  // Node bị ẩn do có tổ tiên đang thu gọn.
  const hidden = (() => {
    const set = new Set<string>()
    for (const n of map.nodes) {
      if (n.collapsed) {
        const d = descendantIds(map, n.id)
        d.delete(n.id)
        d.forEach((id) => set.add(id))
      }
    }
    return set
  })()

  // Điểm gom các dây nối tới node con, nằm sát mép node về phía trọng tâm các con.
  const junctionOf = (node: MindNode) => {
    const c = posOf(node)
    const kids = childrenOf(map, node.id)
    if (kids.length === 0) return c
    let kx = 0
    let ky = 0
    for (const k of kids) {
      const p = posOf(k)
      kx += p.x
      ky += p.y
    }
    let dx = kx / kids.length - c.x
    let dy = ky / kids.length - c.y
    const len = Math.hypot(dx, dy) || 1
    dx /= len
    dy /= len
    const hw = nodeWidth(node.text) / 2
    const hh = NODE_H / 2
    const t = Math.min(hw / (Math.abs(dx) || 1e-6), hh / (Math.abs(dy) || 1e-6))
    return { x: c.x + dx * (t + 6), y: c.y + dy * (t + 6) }
  }

  const toWorld = (clientX: number, clientY: number) => {
    const rect = containerRef.current!.getBoundingClientRect()
    return {
      x: (clientX - rect.left - vp.tx) / vp.scale,
      y: (clientY - rect.top - vp.ty) / vp.scale,
    }
  }

  const nodeAt = (wx: number, wy: number, exclude: Set<string>): MindNode | null => {
    for (let i = map.nodes.length - 1; i >= 0; i--) {
      const n = map.nodes[i]
      if (exclude.has(n.id) || hidden.has(n.id)) continue
      const w = nodeWidth(n.text)
      if (Math.abs(wx - n.x) <= w / 2 && Math.abs(wy - n.y) <= NODE_H / 2) return n
    }
    return null
  }

  const toggleCollapse = (id: string) => {
    const next = clone(map)
    const node = next.nodes.find((n) => n.id === id)
    if (node) node.collapsed = !node.collapsed
    onChange(next)
  }

  // ----- fit view -----
  const fitView = useCallback(() => {
    const el = containerRef.current
    if (!el || map.nodes.length === 0) return
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const n of map.nodes) {
      const w = nodeWidth(n.text)
      minX = Math.min(minX, n.x - w / 2)
      maxX = Math.max(maxX, n.x + w / 2)
      minY = Math.min(minY, n.y - NODE_H / 2)
      maxY = Math.max(maxY, n.y + NODE_H / 2)
    }
    const pad = 70
    const cw = el.clientWidth
    const ch = el.clientHeight
    const scale = clamp(
      Math.min(cw / (maxX - minX + pad * 2), ch / (maxY - minY + pad * 2)),
      MIN_SCALE,
      1.4,
    )
    setVp({
      scale,
      tx: cw / 2 - ((minX + maxX) / 2) * scale,
      ty: ch / 2 - ((minY + maxY) / 2) * scale,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map])

  useEffect(() => {
    if (didFit.current) return
    didFit.current = true
    const id = requestAnimationFrame(fitView)
    return () => cancelAnimationFrame(id)
  }, [fitView])

  // Sau khi «sắp xếp tự động» đổi toạ độ (map cập nhật → fitView có toạ độ mới), fit lại khung.
  useEffect(() => {
    if (refitRef.current) {
      refitRef.current = false
      fitView()
    }
  }, [fitView])

  // ----- zoom (wheel, non-passive để preventDefault) -----
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const cx = e.clientX - rect.left
      const cy = e.clientY - rect.top
      setVp((v) => {
        const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1
        const scale = clamp(v.scale * factor, MIN_SCALE, MAX_SCALE)
        const wx = (cx - v.tx) / v.scale
        const wy = (cy - v.ty) / v.scale
        return { scale, tx: cx - wx * scale, ty: cy - wy * scale }
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // Khi vừa thoát chế độ soạn, trả focus về canvas để phím tắt / mũi tên tiếp tục hoạt động.
  useEffect(() => {
    if (wasEditing.current && editingId === null) focusCanvas()
    wasEditing.current = editingId !== null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId])

  const focusCanvas = () => containerRef.current?.focus({ preventScroll: true })

  // Bắt đầu soạn một node có sẵn (double-click / F2) — không phải draft.
  const startEdit = (id: string, text: string) => {
    setDraftId(null)
    setEditingId(id)
    setEditText(text)
  }

  // ----- thao tác model -----
  const addChild = (parentId: string) => {
    const parent = map.nodes.find((n) => n.id === parentId)
    if (!parent) return
    const sibs = childrenOf(map, parentId)
    const y = sibs.length ? Math.max(...sibs.map((s) => s.y)) + SIB_DY : parent.y
    const node: MindNode = { id: uid(), text: 'Ý mới', parentId, x: parent.x + CHILD_DX, y }
    const next = clone(map)
    next.nodes.push(node)
    onChange(next)
    selectOne(node.id)
    setEditingId(node.id)
    setEditText(node.text)
    setDraftId(node.id) // vừa tạo → Esc sẽ xoá
  }

  const addSibling = (nodeId: string) => {
    const node = map.nodes.find((n) => n.id === nodeId)
    if (!node) return
    if (node.parentId === null) return addChild(nodeId)
    const newNode: MindNode = {
      id: uid(),
      text: 'Ý mới',
      parentId: node.parentId,
      x: node.x,
      y: node.y + SIB_DY,
    }
    const next = clone(map)
    next.nodes.push(newNode)
    onChange(next)
    selectOne(newNode.id)
    setEditingId(newNode.id)
    setEditText(newNode.text)
    setDraftId(newNode.id)
  }

  // Xoá tất cả node đang chọn (kèm cây con), bỏ qua node gốc.
  const deleteSelected = () => {
    const rm = new Set<string>()
    for (const id of selectedIds) {
      const node = map.nodes.find((n) => n.id === id)
      if (!node || node.parentId === null) continue
      descendantIds(map, id).forEach((x) => rm.add(x))
    }
    if (rm.size === 0) return
    onChange({ nodes: map.nodes.filter((n) => !rm.has(n.id)) })
    setSelectedIds(new Set())
  }

  // Lưu text đang soạn, thoát edit (node vẫn được chọn). Không tạo node mới.
  const commitEdit = () => {
    if (editingId) {
      const next = clone(map)
      const node = next.nodes.find((n) => n.id === editingId)
      if (node) node.text = editText.trim() || '…'
      onChange(next)
    }
    setEditingId(null)
    setDraftId(null)
  }

  // Esc khi đang soạn: nếu là draft (node vừa tạo) → xoá và về node cha; nếu không → huỷ soạn.
  const cancelEdit = () => {
    if (editingId && draftId === editingId) {
      const node = map.nodes.find((n) => n.id === editingId)
      const parentId = node?.parentId ?? null
      const rm = descendantIds(map, editingId)
      onChange({ nodes: map.nodes.filter((n) => !rm.has(n.id)) })
      selectOne(parentId)
    }
    setEditingId(null)
    setDraftId(null)
  }

  // ----- điều hướng bằng phím mũi tên (không gian) -----
  const navigate = (dx: number, dy: number) => {
    if (!selectedId) return
    const cur = map.nodes.find((n) => n.id === selectedId)
    if (!cur) return
    let best: MindNode | null = null
    let bestScore = Infinity
    for (const n of map.nodes) {
      if (n.id === cur.id || hidden.has(n.id)) continue
      const vx = n.x - cur.x
      const vy = n.y - cur.y
      const proj = vx * dx + vy * dy // khoảng cách theo hướng
      if (proj <= 0) continue
      const off = Math.abs(vx * dy - vy * dx) // lệch vuông góc
      if (off > proj * 1.6) continue // ngoài "hình nón" ~58°
      const score = proj + off * 2
      if (score < bestScore) {
        bestScore = score
        best = n
      }
    }
    if (best) {
      selectOne(best.id)
      ensureVisible(best)
    }
  }

  // Nếu node nằm ngoài khung nhìn thì kéo view để đưa nó vào giữa.
  const ensureVisible = (n: MindNode) => {
    const el = containerRef.current
    if (!el) return
    const margin = 60
    const sx = n.x * vp.scale + vp.tx
    const sy = n.y * vp.scale + vp.ty
    let ntx = vp.tx
    let nty = vp.ty
    if (sx < margin || sx > el.clientWidth - margin) ntx = el.clientWidth / 2 - n.x * vp.scale
    if (sy < margin || sy > el.clientHeight - margin) nty = el.clientHeight / 2 - n.y * vp.scale
    if (ntx !== vp.tx || nty !== vp.ty) setVp((v) => ({ ...v, tx: ntx, ty: nty }))
  }

  const applyLayout = (mode: LayoutMode) => {
    refitRef.current = true // fit lại khung sau khi toạ độ mới được áp dụng
    setLastLayout(mode)
    onChange(computeLayout(map, mode, styleMode === 'minimal'))
    setLayoutMenuOpen(false)
  }

  // Đổi kiểu trình bày; nếu đã từng chọn 1 layout thì sắp lại (tối giản = sát nhau).
  const applyStyle = (mode: 'default' | 'minimal') => {
    setStyleMode(mode)
    setStyleMenuOpen(false)
    if (lastLayout) {
      refitRef.current = true
      onChange(computeLayout(map, lastLayout, mode === 'minimal'))
    }
  }

  // Zoom quanh tâm khung nhìn, bước ±10% (snap về bội số 10%).
  const zoomBy = (delta: number) => {
    const el = containerRef.current
    if (!el) return
    const cx = el.clientWidth / 2
    const cy = el.clientHeight / 2
    setVp((v) => {
      const scale = clamp((Math.round(v.scale * 10) + delta) / 10, MIN_SCALE, MAX_SCALE)
      const wx = (cx - v.tx) / v.scale
      const wy = (cy - v.ty) / v.scale
      return { scale, tx: cx - wx * scale, ty: cy - wy * scale }
    })
  }

  // ----- kéo node -----
  const onNodePointerDown = (e: ReactPointerEvent, node: MindNode) => {
    if (editingId) return
    e.stopPropagation()
    const additive = e.shiftKey || e.metaKey || e.ctrlKey
    if (additive) {
      // Thêm/bớt node khỏi vùng chọn, không kéo.
      const s = new Set(selectedIds)
      s.has(node.id) ? s.delete(node.id) : s.add(node.id)
      setSelectedIds(s)
      return
    }
    // Nếu node nằm trong vùng chọn nhiều → kéo cả nhóm; ngược lại chọn riêng nó.
    let group: string[] | null = null
    if (selectedIds.size > 1 && selectedIds.has(node.id)) {
      group = [...selectedIds]
    } else {
      setSelectedIds(new Set([node.id]))
    }
    containerRef.current?.setPointerCapture(e.pointerId)
    dragRef.current = {
      id: node.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: node.x,
      origY: node.y,
      blocked: descendantIds(map, node.id),
      isRoot: node.parentId === null,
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
    if (editingId) commitEdit()
    containerRef.current?.setPointerCapture(e.pointerId)
    // Chế độ bàn tay / chuột giữa / giữ Space → pan; ngược lại → vẽ khung chọn nhiều node.
    if (e.button === 1 || spaceHeld || tool === 'hand') {
      panRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origTx: vp.tx,
        origTy: vp.ty,
        moved: false,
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
      if (!p.moved && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > 4) p.moved = true
      setVp((v) => ({ ...v, tx: p.origTx + (e.clientX - p.startX), ty: p.origTy + (e.clientY - p.startY) }))
    }
  }

  const onPointerUp = (e: ReactPointerEvent) => {
    try {
      containerRef.current?.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    const d = dragRef.current
    if (d) {
      dragRef.current = null
      if (d.group) {
        const gd = groupDrag
        setGroupDrag(null)
        if (d.moved && gd) {
          const next = clone(map)
          for (const n of next.nodes) {
            if (gd.ids.has(n.id)) {
              n.x += gd.dx
              n.y += gd.dy
            }
          }
          onChange(next)
        }
        return
      }
      const pos = dragPos
      const hover = hoverId
      setDragId(null)
      setDragPos(null)
      setHoverId(null)
      if (d.moved) {
        const next = clone(map)
        const node = next.nodes.find((n) => n.id === d.id)
        if (node) {
          const reparent =
            hover && !d.isRoot && hover !== node.parentId && !d.blocked.has(hover)
          if (reparent) {
            const parent = next.nodes.find((n) => n.id === hover)!
            const sibs = next.nodes.filter((n) => n.parentId === hover && n.id !== node.id)
            // Vị trí "đẹp" cho node mới dưới nhánh đích: cùng cột với các con hiện có,
            // đặt ngay dưới con thấp nhất (nếu chưa có con thì lệch phải parent một bậc).
            const tx = sibs.length ? sibs.reduce((s, k) => s + k.x, 0) / sibs.length : parent.x + CHILD_DX
            const ty = sibs.length ? Math.max(...sibs.map((k) => k.y)) + SIB_DY : parent.y
            // Dịch cả cây con (gồm chính node) giữ nguyên hình dạng tương đối.
            const dx = tx - d.origX
            const dy = ty - d.origY
            for (const n of next.nodes) {
              if (d.blocked.has(n.id)) {
                n.x += dx
                n.y += dy
              }
            }
            node.parentId = hover
          } else if (pos) {
            // Kéo tự do: chỉ dịch node, đường nối co giãn theo.
            node.x = pos.x
            node.y = pos.y
          }
        }
        onChange(next)
      }
      return
    }
    if (selRef.current) {
      const w = toWorld(e.clientX, e.clientY)
      const moved =
        Math.abs(w.x - selRef.current.sx) > 3 / vp.scale ||
        Math.abs(w.y - selRef.current.sy) > 3 / vp.scale
      selRef.current = null
      setSelRect(null)
      if (!moved) setSelectedIds(new Set()) // click nền → bỏ chọn
      return
    }
    panRef.current = null
  }

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (editingId) return
    if (e.key === ' ') {
      e.preventDefault()
      setSpaceHeld(true) // giữ Space để pan bằng kéo nền
      return
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.size) {
      e.preventDefault()
      deleteSelected()
      return
    }
    if (!selectedId) return // các thao tác dưới cần đúng 1 node được chọn
    if (e.key === 'Tab') {
      e.preventDefault()
      addChild(selectedId)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      addSibling(selectedId)
    } else if (e.key === 'F2') {
      e.preventDefault()
      const n = map.nodes.find((x) => x.id === selectedId)
      if (n) startEdit(n.id, n.text)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      navigate(1, 0)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      navigate(-1, 0)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      navigate(0, 1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      navigate(0, -1)
    }
  }

  const onKeyUp = (e: ReactKeyboardEvent) => {
    if (e.key === ' ') setSpaceHeld(false)
  }

  // ----- render -----
  const edgePath = (p: { x: number; y: number }, c: { x: number; y: number }) => {
    const midX = (p.x + c.x) / 2
    return `M ${p.x} ${p.y} C ${midX} ${p.y}, ${midX} ${c.y}, ${c.x} ${c.y}`
  }

  // Node đang chọn (và không đang soạn) → hiện gợi ý thêm node bằng nút +.
  const selNode = selectedId ? map.nodes.find((n) => n.id === selectedId) : undefined
  const showAdd = selNode && editingId !== selNode.id && dragId !== selNode.id
  const CHILD_OFF = 74 // khoảng cách từ mép phải node tới nút + con
  const SIB_OFF = 48 // khoảng cách từ mép dưới node tới nút + cùng cấp
  const selW = selNode ? nodeWidth(selNode.text) : 0
  const childAdd = selNode ? { x: selNode.x + selW / 2 + CHILD_OFF, y: selNode.y } : null
  const sibAdd = selNode ? { x: selNode.x, y: selNode.y + NODE_H / 2 + SIB_OFF } : null

  return (
    <div className="mm-canvas-wrap">
      <div className="mm-tools ed-bar">
        <div className="mm-mode-group">
          <button
            className={`mm-tool mm-icon${tool === 'hand' ? ' active' : ''}`}
            title="Chế độ bàn tay — kéo để di chuyển khung"
            aria-pressed={tool === 'hand'}
            onClick={() => setTool('hand')}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2" />
              <path d="M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2" />
              <path d="M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8" />
              <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-6-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
            </svg>
          </button>
          <button
            className={`mm-tool mm-icon${tool === 'select' ? ' active' : ''}`}
            title="Chế độ chọn — kéo để chọn node"
            aria-pressed={tool === 'select'}
            onClick={() => setTool('select')}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="4 3">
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
                    onClick={() => applyStyle(mode)}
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
        {/* Nút chung của trình soạn thảo (Xuất markdown) đứng ở mép phải, đúng
            chỗ nó đứng trong mọi loại note khác */}
        <span className="ed-spacer" />
        {trailing}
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
      >
        <div
          className="mm-world"
          style={{ transform: `translate(${vp.tx}px, ${vp.ty}px) scale(${vp.scale})` }}
        >
          <svg className="mm-edges" width={1} height={1}>
            <defs>
              <marker
                id="mm-arrow"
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
              const parent = map.nodes.find((p) => p.id === n.parentId)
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
                markerEnd="url(#mm-arrow)"
                fill="none"
              />
            )}
            {showAdd && selNode && sibAdd && (
              <path
                className="mm-add-connector dashed"
                d={`M ${selNode.x} ${selNode.y + NODE_H / 2} L ${sibAdd.x} ${sibAdd.y - 15}`}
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
            const p = posOf(n)
            const w = nodeWidth(n.text)
            const cls = [
              'mm-node',
              n.parentId === null ? 'root' : '',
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
                style={{ left: p.x, top: p.y, width: w, height: NODE_H }}
                onPointerDown={(e) => onNodePointerDown(e, n)}
                onDoubleClick={(e) => {
                  e.stopPropagation()
                  startEdit(n.id, n.text)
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
                    onBlur={commitEdit}
                    onKeyDown={(e) => {
                      e.stopPropagation()
                      if (e.key === 'Enter' || e.key === 'Tab') {
                        e.preventDefault()
                        commitEdit() // chỉ lưu; nhấn thêm lần nữa (ngoài edit) mới tạo node mới
                      } else if (e.key === 'Escape') {
                        e.preventDefault()
                        cancelEdit()
                      }
                    }}
                  />
                ) : (
                  <span className="mm-node-label">{n.text}</span>
                )}
              </div>
            )
          })}

          {map.nodes.map((n) => {
            if (hidden.has(n.id) || childrenOf(map, n.id).length === 0) return null
            const j = junctionOf(n)
            const count = descendantIds(map, n.id).size - 1
            return (
              <button
                key={`t-${n.id}`}
                className={`mm-toggle${n.collapsed ? ' collapsed' : ''}`}
                style={{ left: j.x, top: j.y }}
                title={n.collapsed ? `Bung ${count} node` : 'Thu gọn'}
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
                addChild(selNode.id)
              }}
            >
              <span className="mm-add">＋</span>
              <span className="mm-add-label">[Tab] tạo nhánh con</span>
            </div>
          )}
          {showAdd && selNode && sibAdd && (
            <div
              className="mm-add-wrap"
              style={{ left: sibAdd.x, top: sibAdd.y }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                addSibling(selNode.id)
              }}
            >
              <span className="mm-add">＋</span>
              <span className="mm-add-label">[Enter] tạo cùng cấp</span>
            </div>
          )}
        </div>

        <div className="mm-help">
          Chế độ ✋ kéo nền để di chuyển khung · chế độ ▢ kéo nền để chọn nhiều node (Shift+click thêm/bớt) ·
          kéo node đã chọn để di chuyển cả nhóm · giữ Space hoặc chuột giữa để di chuyển khung · kéo node vào nhánh để nối · double-click để sửa
        </div>
      </div>
    </div>
  )
}
