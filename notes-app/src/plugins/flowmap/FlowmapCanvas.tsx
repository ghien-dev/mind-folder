import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import {
  autoLayout,
  DIR_OPTIONS,
  SHAPES,
  uid,
  type EdgeStyle,
  type FlowDir,
  type FlowMap,
  type FlowNode,
  type FlowShape,
} from './model'

const MIN_SCALE = 0.3
const MAX_SCALE = 2.5
const NODE_FONT = "600 13px -apple-system, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif"

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const clone = (map: FlowMap): FlowMap => ({
  dir: map.dir,
  nodes: map.nodes.map((n) => ({ ...n })),
  edges: map.edges.map((e) => ({ ...e })),
})

// Đo bề rộng text (dùng chung 1 canvas 2d).
let measureCtx: CanvasRenderingContext2D | null = null
function textWidth(text: string): number {
  if (!measureCtx) {
    measureCtx = document.createElement('canvas').getContext('2d')
    if (measureCtx) measureCtx.font = NODE_FONT
  }
  return measureCtx ? measureCtx.measureText(text || ' ').width : (text || ' ').length * 8
}

// Kích thước hộp node theo nội dung + hình khối.
function sizeOf(node: FlowNode): { w: number; h: number } {
  const tw = textWidth(node.text)
  switch (node.shape) {
    case 'decision':
      return { w: clamp(tw * 1.35 + 52, 96, 260), h: 72 }
    case 'terminal':
      return { w: clamp(tw + 56, 92, 300), h: 46 }
    case 'io':
      return { w: clamp(tw + 64, 96, 300), h: 48 }
    case 'database':
      return { w: clamp(tw + 48, 88, 280), h: 60 }
    case 'subroutine':
      return { w: clamp(tw + 58, 96, 300), h: 48 }
    default:
      return { w: clamp(tw + 40, 80, 300), h: 46 }
  }
}

// Giao điểm của tia (từ tâm node theo hướng dir) với biên hộp — điểm neo dây nối.
function anchor(cx: number, cy: number, w: number, h: number, dx: number, dy: number) {
  const hw = w / 2
  const hh = h / 2
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len
  const t = Math.min(hw / (Math.abs(ux) || 1e-6), hh / (Math.abs(uy) || 1e-6))
  return { x: cx + ux * t, y: cy + uy * t }
}

interface Viewport {
  tx: number
  ty: number
  scale: number
}
type Tool = 'select' | 'hand' | 'connect'

interface DragState {
  startX: number
  startY: number
  moved: boolean
  origin: Map<string, { x: number; y: number }>
}
interface PanState {
  startX: number
  startY: number
  origTx: number
  origTy: number
  moved: boolean
}
interface ConnectState {
  from: string
  x: number
  y: number
  moved: boolean
}

// Vẽ đường viền hình khối bằng SVG lấp đầy hộp node.
function ShapeSvg({ shape, w, h }: { shape: FlowShape; w: number; h: number }) {
  const r = 9
  const io = 15
  const cyl = 8
  let body: JSX.Element
  const extra: JSX.Element[] = []
  switch (shape) {
    case 'terminal':
      body = <rect x={1} y={1} width={w - 2} height={h - 2} rx={h / 2} className="fm-outline" />
      break
    case 'decision':
      body = (
        <polygon
          points={`${w / 2},1 ${w - 1},${h / 2} ${w / 2},${h - 1} 1,${h / 2}`}
          className="fm-outline"
        />
      )
      break
    case 'io':
      body = (
        <polygon
          points={`${io},1 ${w - 1},1 ${w - io},${h - 1} 1,${h - 1}`}
          className="fm-outline"
        />
      )
      break
    case 'database':
      body = (
        <path
          d={`M1,${cyl} A ${w / 2 - 1} ${cyl} 0 0 1 ${w - 1} ${cyl} L ${w - 1} ${h - cyl} A ${
            w / 2 - 1
          } ${cyl} 0 0 1 1 ${h - cyl} Z`}
          className="fm-outline"
        />
      )
      extra.push(
        <path
          key="cap"
          d={`M1,${cyl} A ${w / 2 - 1} ${cyl} 0 0 0 ${w - 1} ${cyl}`}
          className="fm-outline-line"
          fill="none"
        />,
      )
      break
    case 'subroutine':
      body = <rect x={1} y={1} width={w - 2} height={h - 2} rx={4} className="fm-outline" />
      extra.push(
        <line key="l" x1={8} y1={1} x2={8} y2={h - 1} className="fm-outline-line" />,
        <line key="r" x1={w - 8} y1={1} x2={w - 8} y2={h - 1} className="fm-outline-line" />,
      )
      break
    default:
      body = <rect x={1} y={1} width={w - 2} height={h - 2} rx={r} className="fm-outline" />
  }
  return (
    <svg className="fm-shape" width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      {body}
      {extra}
    </svg>
  )
}

export function FlowmapCanvas({
  map,
  onChange,
  trailing,
}: {
  map: FlowMap
  onChange: (map: FlowMap) => void
  /** Nút dùng chung của trình soạn thảo, nối vào mép phải thanh công cụ canvas */
  trailing?: ReactNode
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [vp, setVp] = useState<Viewport>({ tx: 0, ty: 0, scale: 1 })
  const [tool, setTool] = useState<Tool>('select')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editEdgeId, setEditEdgeId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [hoverTarget, setHoverTarget] = useState<string | null>(null)
  const [spaceHeld, setSpaceHeld] = useState(false)
  const [shapeMenuOpen, setShapeMenuOpen] = useState(false)
  const [dirMenuOpen, setDirMenuOpen] = useState(false)
  // Cưỡng bức render khi kéo (dùng ref cho toạ độ để mượt, tick để vẽ lại).
  const [, forceTick] = useState(0)
  const tick = () => forceTick((t) => t + 1)

  const dragRef = useRef<DragState | null>(null)
  const panRef = useRef<PanState | null>(null)
  const connectRef = useRef<ConnectState | null>(null)
  const liveRef = useRef<Map<string, { x: number; y: number }>>(new Map())
  const didFit = useRef(false)
  const refitRef = useRef(false)
  const wasEditing = useRef(false)

  const selectedId = selectedIds.size === 1 ? [...selectedIds][0] : null

  // Toạ độ hiển thị (khi đang kéo lấy từ liveRef).
  const posOf = (n: FlowNode) => liveRef.current.get(n.id) ?? { x: n.x, y: n.y }

  const toWorld = (clientX: number, clientY: number) => {
    const rect = containerRef.current!.getBoundingClientRect()
    return {
      x: (clientX - rect.left - vp.tx) / vp.scale,
      y: (clientY - rect.top - vp.ty) / vp.scale,
    }
  }

  const nodeAt = (wx: number, wy: number, exclude?: string): FlowNode | null => {
    for (let i = map.nodes.length - 1; i >= 0; i--) {
      const n = map.nodes[i]
      if (n.id === exclude) continue
      const p = posOf(n)
      const { w, h } = sizeOf(n)
      if (Math.abs(wx - p.x) <= w / 2 && Math.abs(wy - p.y) <= h / 2) return n
    }
    return null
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
      const { w, h } = sizeOf(n)
      minX = Math.min(minX, n.x - w / 2)
      maxX = Math.max(maxX, n.x + w / 2)
      minY = Math.min(minY, n.y - h / 2)
      maxY = Math.max(maxY, n.y + h / 2)
    }
    const pad = 80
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

  useEffect(() => {
    if (refitRef.current) {
      refitRef.current = false
      fitView()
    }
  }, [fitView])

  // ----- zoom bằng con lăn -----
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

  useEffect(() => {
    if (wasEditing.current && editingId === null && editEdgeId === null) focusCanvas()
    wasEditing.current = editingId !== null || editEdgeId !== null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId, editEdgeId])

  const focusCanvas = () => containerRef.current?.focus({ preventScroll: true })

  // ----- thao tác model -----
  const viewportCenterWorld = () => {
    const el = containerRef.current
    if (!el) return { x: 0, y: 0 }
    return {
      x: (el.clientWidth / 2 - vp.tx) / vp.scale,
      y: (el.clientHeight / 2 - vp.ty) / vp.scale,
    }
  }

  const addNode = (shape: FlowShape) => {
    const c = viewportCenterWorld()
    const jitter = map.nodes.length * 8
    const node: FlowNode = {
      id: uid(),
      text: SHAPES.find((s) => s.shape === shape)?.label ?? 'Node',
      shape,
      x: Math.round(c.x + (jitter % 48)),
      y: Math.round(c.y + (jitter % 48)),
    }
    const next = clone(map)
    next.nodes.push(node)
    onChange(next)
    setSelectedIds(new Set([node.id]))
    setSelectedEdge(null)
    setShapeMenuOpen(false)
    // vào chế độ soạn ngay
    setEditingId(node.id)
    setEditText('')
  }

  const setShapeOfSelected = (shape: FlowShape) => {
    if (selectedIds.size === 0) return
    const next = clone(map)
    for (const n of next.nodes) if (selectedIds.has(n.id)) n.shape = shape
    onChange(next)
  }

  const setEdgeStyle = (style: EdgeStyle) => {
    if (!selectedEdge) return
    const next = clone(map)
    const e = next.edges.find((x) => x.id === selectedEdge)
    if (e) e.style = style
    onChange(next)
  }

  const changeDir = (dir: FlowDir) => {
    refitRef.current = true
    onChange(autoLayout({ ...clone(map), dir }))
    setDirMenuOpen(false)
  }

  const doAutoLayout = () => {
    refitRef.current = true
    onChange(autoLayout(clone(map)))
  }

  const deleteSelection = () => {
    if (selectedIds.size === 0 && !selectedEdge) return
    const next = clone(map)
    next.nodes = next.nodes.filter((n) => !selectedIds.has(n.id))
    next.edges = next.edges.filter(
      (e) => e.id !== selectedEdge && !selectedIds.has(e.from) && !selectedIds.has(e.to),
    )
    onChange(next)
    setSelectedIds(new Set())
    setSelectedEdge(null)
  }

  const startEditNode = (id: string, text: string) => {
    setEditEdgeId(null)
    setEditingId(id)
    setEditText(text)
  }
  const startEditEdge = (id: string, label: string) => {
    setEditingId(null)
    setEditEdgeId(id)
    setEditText(label)
  }

  const commitEdit = () => {
    if (editingId) {
      const next = clone(map)
      const n = next.nodes.find((x) => x.id === editingId)
      if (n) n.text = editText.trim() || '…'
      onChange(next)
    } else if (editEdgeId) {
      const next = clone(map)
      const e = next.edges.find((x) => x.id === editEdgeId)
      if (e) e.label = editText.trim() || undefined
      onChange(next)
    }
    setEditingId(null)
    setEditEdgeId(null)
  }
  const cancelEdit = () => {
    setEditingId(null)
    setEditEdgeId(null)
  }

  // ----- kéo node -----
  const onNodePointerDown = (e: ReactPointerEvent, node: FlowNode) => {
    if (editingId || editEdgeId) return
    e.stopPropagation()
    containerRef.current?.setPointerCapture(e.pointerId)

    if (tool === 'connect') {
      const w = toWorld(e.clientX, e.clientY)
      connectRef.current = { from: node.id, x: w.x, y: w.y, moved: false }
      setSelectedEdge(null)
      tick()
      return
    }

    const additive = e.shiftKey || e.metaKey || e.ctrlKey
    let ids: Set<string>
    if (additive) {
      ids = new Set(selectedIds)
      ids.has(node.id) ? ids.delete(node.id) : ids.add(node.id)
      setSelectedIds(ids)
      setSelectedEdge(null)
      return
    }
    if (selectedIds.size > 1 && selectedIds.has(node.id)) {
      ids = new Set(selectedIds)
    } else {
      ids = new Set([node.id])
      setSelectedIds(ids)
    }
    setSelectedEdge(null)
    const origin = new Map<string, { x: number; y: number }>()
    for (const n of map.nodes) if (ids.has(n.id)) origin.set(n.id, { x: n.x, y: n.y })
    liveRef.current = new Map(origin)
    dragRef.current = { startX: e.clientX, startY: e.clientY, moved: false, origin }
  }

  const onBgPointerDown = (e: ReactPointerEvent) => {
    if (editingId || editEdgeId) commitEdit()
    containerRef.current?.setPointerCapture(e.pointerId)
    setSelectedEdge(null)
    if (e.button === 1 || spaceHeld || tool === 'hand') {
      panRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origTx: vp.tx,
        origTy: vp.ty,
        moved: false,
      }
    } else {
      // click nền (select/connect) → sẽ bỏ chọn ở pointer up nếu không kéo
      panRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origTx: vp.tx,
        origTy: vp.ty,
        moved: false,
      }
    }
  }

  const onPointerMove = (e: ReactPointerEvent) => {
    const cn = connectRef.current
    if (cn) {
      const w = toWorld(e.clientX, e.clientY)
      cn.x = w.x
      cn.y = w.y
      cn.moved = true
      const hit = nodeAt(w.x, w.y, cn.from)
      setHoverTarget(hit ? hit.id : null)
      tick()
      return
    }
    const d = dragRef.current
    if (d) {
      const ddx = (e.clientX - d.startX) / vp.scale
      const ddy = (e.clientY - d.startY) / vp.scale
      if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 4) d.moved = true
      const live = new Map<string, { x: number; y: number }>()
      for (const [id, o] of d.origin) live.set(id, { x: o.x + ddx, y: o.y + ddy })
      liveRef.current = live
      tick()
      return
    }
    const p = panRef.current
    if (p) {
      if (!p.moved && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > 4) p.moved = true
      if (p.moved) setVp((v) => ({ ...v, tx: p.origTx + (e.clientX - p.startX), ty: p.origTy + (e.clientY - p.startY) }))
    }
  }

  const onPointerUp = (e: ReactPointerEvent) => {
    try {
      containerRef.current?.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    const cn = connectRef.current
    if (cn) {
      connectRef.current = null
      const w = toWorld(e.clientX, e.clientY)
      const target = nodeAt(w.x, w.y, cn.from)
      setHoverTarget(null)
      if (target && target.id !== cn.from) {
        const exists = map.edges.some((ed) => ed.from === cn.from && ed.to === target.id)
        if (!exists) {
          const next = clone(map)
          next.edges.push({ id: uid(), from: cn.from, to: target.id })
          onChange(next)
        }
      }
      tick()
      return
    }
    const d = dragRef.current
    if (d) {
      dragRef.current = null
      if (d.moved) {
        const next = clone(map)
        for (const n of next.nodes) {
          const p = liveRef.current.get(n.id)
          if (p) {
            n.x = Math.round(p.x)
            n.y = Math.round(p.y)
          }
        }
        onChange(next)
      }
      liveRef.current = new Map()
      tick()
      return
    }
    const p = panRef.current
    panRef.current = null
    if (p && !p.moved) {
      // click nền không kéo → bỏ chọn
      setSelectedIds(new Set())
      setSelectedEdge(null)
    }
  }

  const onBgDoubleClick = (e: ReactMouseEvent) => {
    if (tool === 'hand') return
    const w = toWorld(e.clientX, e.clientY)
    const node: FlowNode = { id: uid(), text: 'Xử lý', shape: 'process', x: Math.round(w.x), y: Math.round(w.y) }
    const next = clone(map)
    next.nodes.push(node)
    onChange(next)
    setSelectedIds(new Set([node.id]))
    setEditingId(node.id)
    setEditText('')
  }

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (editingId || editEdgeId) return
    if (e.key === ' ') {
      e.preventDefault()
      setSpaceHeld(true)
      return
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      deleteSelection()
      return
    }
    if (e.key === 'Escape') {
      setSelectedIds(new Set())
      setSelectedEdge(null)
      return
    }
    if (e.key === 'F2' && selectedId) {
      e.preventDefault()
      const n = map.nodes.find((x) => x.id === selectedId)
      if (n) startEditNode(n.id, n.text)
    }
  }
  const onKeyUp = (e: ReactKeyboardEvent) => {
    if (e.key === ' ') setSpaceHeld(false)
  }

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

  // ----- geometry cho dây nối -----
  const edgeGeom = (fromId: string, toId: string) => {
    const a = map.nodes.find((n) => n.id === fromId)
    const b = map.nodes.find((n) => n.id === toId)
    if (!a || !b) return null
    const pa = posOf(a)
    const pb = posOf(b)
    const sa = sizeOf(a)
    const sb = sizeOf(b)
    const dx = pb.x - pa.x
    const dy = pb.y - pa.y
    const p1 = anchor(pa.x, pa.y, sa.w, sa.h, dx, dy)
    const p2 = anchor(pb.x, pb.y, sb.w, sb.h, -dx, -dy)
    return { p1, p2, mid: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 } }
  }

  const connecting = connectRef.current
  const activeShape =
    selectedIds.size > 0
      ? map.nodes.find((n) => selectedIds.has(n.id))?.shape ?? null
      : null

  return (
    <div className="mm-canvas-wrap">
      <div className="mm-tools ed-bar">
        {/* Chế độ chuột */}
        <div className="mm-mode-group">
          <button
            className={`mm-tool mm-icon${tool === 'select' ? ' active' : ''}`}
            title="Chọn / di chuyển (V)"
            onClick={() => setTool('select')}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 3l7 17 2.5-6.5L20 11 4 3z" />
            </svg>
          </button>
          <button
            className={`mm-tool mm-icon${tool === 'connect' ? ' active' : ''}`}
            title="Nối node (kéo từ node này sang node khác)"
            onClick={() => setTool('connect')}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="5" cy="6" r="2.4" />
              <circle cx="19" cy="18" r="2.4" />
              <path d="M7 7.5 17 16.5" />
            </svg>
          </button>
          <button
            className={`mm-tool mm-icon${tool === 'hand' ? ' active' : ''}`}
            title="Di chuyển khung (Space)"
            onClick={() => setTool('hand')}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2" />
              <path d="M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2" />
              <path d="M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8" />
              <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-6-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
            </svg>
          </button>
        </div>

        {/* Thêm hình khối */}
        <div className="mm-menu-wrap">
          <button className="mm-tool" onClick={() => setShapeMenuOpen((v) => !v)}>
            ＋ Thêm khối ▾
          </button>
          {shapeMenuOpen && (
            <>
              <div className="mm-menu-overlay" onClick={() => setShapeMenuOpen(false)} />
              <div className="mm-menu">
                {SHAPES.map((s) => (
                  <button key={s.shape} className="mm-menu-item fm-menu-item" onClick={() => addNode(s.shape)}>
                    <span className="fm-menu-icon" data-shape={s.shape} />
                    <span className="fm-menu-text">
                      <b>{s.label}</b>
                      <em>{s.hint}</em>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Hình khối của node đang chọn */}
        {selectedIds.size > 0 && (
          <div className="mm-menu-wrap">
            <div className="fm-shape-picker" title="Đổi hình khối của node đang chọn">
              {SHAPES.map((s) => (
                <button
                  key={s.shape}
                  className={`fm-shape-btn${activeShape === s.shape ? ' active' : ''}`}
                  title={s.label}
                  onClick={() => setShapeOfSelected(s.shape)}
                >
                  <span className="fm-menu-icon" data-shape={s.shape} />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Kiểu đường nối khi chọn 1 edge */}
        {selectedEdge && (
          <div className="fm-shape-picker" title="Kiểu đường nối">
            {(
              [
                ['solid', 'Liền'],
                ['dashed', 'Nét đứt'],
                ['thick', 'Đậm'],
              ] as const
            ).map(([st, lbl]) => (
              <button key={st} className="fm-edge-btn" onClick={() => setEdgeStyle(st)}>
                {lbl}
              </button>
            ))}
          </div>
        )}

        {/* Hướng luồng */}
        <div className="mm-menu-wrap">
          <button className="mm-tool" onClick={() => setDirMenuOpen((v) => !v)}>
            ⇅ Hướng: {DIR_OPTIONS.find((d) => d.dir === map.dir)?.label} ▾
          </button>
          {dirMenuOpen && (
            <>
              <div className="mm-menu-overlay" onClick={() => setDirMenuOpen(false)} />
              <div className="mm-menu">
                {DIR_OPTIONS.map((d) => (
                  <button
                    key={d.dir}
                    className={`mm-menu-item${map.dir === d.dir ? ' active' : ''}`}
                    onClick={() => changeDir(d.dir)}
                  >
                    {map.dir === d.dir ? '✓ ' : ''}
                    {d.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <button className="mm-tool" title="Tự động sắp xếp" onClick={doAutoLayout}>
          ⌗ Sắp xếp
        </button>
        <button
          className="mm-tool danger"
          disabled={selectedIds.size === 0 && !selectedEdge}
          title="Xoá mục đang chọn (Delete)"
          onClick={deleteSelection}
        >
          🗑 Xoá
        </button>

        <div className="mm-zoom-group">
          <button className="mm-tool" title="Vừa khung" onClick={fitView}>
            ⤢
          </button>
          <button className="mm-tool" title="Phóng to" onClick={() => zoomBy(1)}>
            ＋
          </button>
          <span className="mm-zoom">{Math.round(vp.scale * 100)}%</span>
          <button className="mm-tool" title="Thu nhỏ" onClick={() => zoomBy(-1)}>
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
        className={`mm-canvas fm-canvas${spaceHeld || tool === 'hand' ? ' mm-pan' : ''}${
          tool === 'connect' ? ' fm-connect' : ''
        }`}
        tabIndex={0}
        onPointerDown={onBgPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onDoubleClick={onBgDoubleClick}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
      >
        <div
          className="mm-world"
          style={{ transform: `translate(${vp.tx}px, ${vp.ty}px) scale(${vp.scale})` }}
        >
          <svg className="mm-edges fm-edges" width={1} height={1}>
            <defs>
              <marker
                id="fm-arrow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" className="fm-arrow-head" />
              </marker>
            </defs>
            {map.edges.map((e) => {
              const g = edgeGeom(e.from, e.to)
              if (!g) return null
              const cls = `fm-edge fm-${e.style ?? 'solid'}${selectedEdge === e.id ? ' selected' : ''}`
              return (
                <g key={e.id}>
                  {/* đường trong suốt để dễ click */}
                  <line
                    x1={g.p1.x}
                    y1={g.p1.y}
                    x2={g.p2.x}
                    y2={g.p2.y}
                    className="fm-edge-hit"
                    onPointerDown={(ev) => {
                      ev.stopPropagation()
                      setSelectedEdge(e.id)
                      setSelectedIds(new Set())
                    }}
                    onDoubleClick={(ev) => {
                      ev.stopPropagation()
                      startEditEdge(e.id, e.label ?? '')
                    }}
                  />
                  <line
                    x1={g.p1.x}
                    y1={g.p1.y}
                    x2={g.p2.x}
                    y2={g.p2.y}
                    className={cls}
                    markerEnd="url(#fm-arrow)"
                  />
                </g>
              )
            })}
            {connecting &&
              (() => {
                const a = map.nodes.find((n) => n.id === connecting.from)
                if (!a) return null
                const pa = posOf(a)
                const sa = sizeOf(a)
                const p1 = anchor(pa.x, pa.y, sa.w, sa.h, connecting.x - pa.x, connecting.y - pa.y)
                return (
                  <line
                    x1={p1.x}
                    y1={p1.y}
                    x2={connecting.x}
                    y2={connecting.y}
                    className="fm-edge fm-temp"
                    markerEnd="url(#fm-arrow)"
                  />
                )
              })()}
          </svg>

          {/* nhãn cạnh (HTML để chỉnh sửa) */}
          {map.edges.map((e) => {
            const g = edgeGeom(e.from, e.to)
            if (!g) return null
            if (editEdgeId === e.id) {
              return (
                <input
                  key={`lbl-${e.id}`}
                  className="fm-edge-input"
                  style={{ left: g.mid.x, top: g.mid.y }}
                  autoFocus
                  value={editText}
                  onChange={(ev) => setEditText(ev.target.value)}
                  onPointerDown={(ev) => ev.stopPropagation()}
                  onBlur={commitEdit}
                  onKeyDown={(ev) => {
                    ev.stopPropagation()
                    if (ev.key === 'Enter') {
                      ev.preventDefault()
                      commitEdit()
                    } else if (ev.key === 'Escape') {
                      ev.preventDefault()
                      cancelEdit()
                    }
                  }}
                />
              )
            }
            if (!e.label) return null
            return (
              <div
                key={`lbl-${e.id}`}
                className="fm-edge-label"
                style={{ left: g.mid.x, top: g.mid.y }}
                onPointerDown={(ev) => {
                  ev.stopPropagation()
                  setSelectedEdge(e.id)
                  setSelectedIds(new Set())
                }}
                onDoubleClick={(ev) => {
                  ev.stopPropagation()
                  startEditEdge(e.id, e.label ?? '')
                }}
              >
                {e.label}
              </div>
            )
          })}

          {/* nodes */}
          {map.nodes.map((n) => {
            const p = posOf(n)
            const { w, h } = sizeOf(n)
            const cls = [
              'fm-node',
              `fm-shape-${n.shape}`,
              selectedIds.has(n.id) ? 'selected' : '',
              hoverTarget === n.id ? 'drop-target' : '',
              connecting?.from === n.id ? 'connect-src' : '',
            ]
              .filter(Boolean)
              .join(' ')
            return (
              <div
                key={n.id}
                className={cls}
                style={{ left: p.x, top: p.y, width: w, height: h }}
                onPointerDown={(e) => onNodePointerDown(e, n)}
                onDoubleClick={(e) => {
                  e.stopPropagation()
                  startEditNode(n.id, n.text)
                }}
              >
                <ShapeSvg shape={n.shape} w={w} h={h} />
                {editingId === n.id ? (
                  <input
                    className="fm-node-input"
                    autoFocus
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    onPointerDown={(e) => e.stopPropagation()}
                    onFocus={(e) => e.currentTarget.select()}
                    onBlur={commitEdit}
                    onKeyDown={(e) => {
                      e.stopPropagation()
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        commitEdit()
                      } else if (e.key === 'Escape') {
                        e.preventDefault()
                        cancelEdit()
                      }
                    }}
                  />
                ) : (
                  <span className="fm-node-label">{n.text}</span>
                )}
              </div>
            )
          })}
        </div>

        <div className="mm-help">
          {tool === 'connect'
            ? 'Chế độ nối: kéo từ một node sang node khác để tạo mũi tên · double-click cạnh để đặt nhãn'
            : 'Kéo để di chuyển node · double-click nền để thêm khối · double-click node/cạnh để sửa · dùng công cụ 🔗 để nối · Delete để xoá'}
        </div>
      </div>
    </div>
  )
}
