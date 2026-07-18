// Mô hình dữ liệu cho Flow map (sơ đồ luồng) tương tác.
//
// Note flowmap được lưu dưới dạng Mermaid flowchart (để nhúng inline vẫn render được),
// kèm một dòng comment `%% polynote-flowmap:{json}` chứa model đầy đủ (toạ độ tự do,
// hình khối). Mermaid bỏ qua dòng `%%` nên phần preview không bị ảnh hưởng.
// Nếu không có marker (vd người dùng dán mermaid thủ công) thì parser sẽ đọc thẳng
// cú pháp mermaid rồi tự sắp xếp.

export type FlowShape =
  | 'terminal' // ([ ]) bo tròn — Bắt đầu / Kết thúc
  | 'process' // [ ]     — Xử lý
  | 'decision' // { }     — Quyết định (hình thoi)
  | 'io' // [/ /]   — Nhập / Xuất (hình bình hành)
  | 'database' // [( )]   — Dữ liệu (hình trụ)
  | 'subroutine' // [[ ]]   — Chương trình con

export type EdgeStyle = 'solid' | 'dashed' | 'thick'
export type FlowDir = 'TD' | 'LR' | 'BT' | 'RL'

export interface FlowNode {
  id: string
  text: string
  shape: FlowShape
  /** toạ độ tâm node trong không gian world */
  x: number
  y: number
}

export interface FlowEdge {
  id: string
  from: string
  to: string
  label?: string
  style?: EdgeStyle
}

export interface FlowMap {
  dir: FlowDir
  nodes: FlowNode[]
  edges: FlowEdge[]
}

const MARKER = 'polynote-flowmap'

export const uid = () =>
  'n' +
  (typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 8)
    : Math.random().toString(36).slice(2, 10))

// ----- metadata hình khối (dùng cho toolbar) -----
export const SHAPES: { shape: FlowShape; label: string; hint: string }[] = [
  { shape: 'terminal', label: 'Bắt đầu / Kết thúc', hint: 'Điểm đầu hoặc cuối luồng' },
  { shape: 'process', label: 'Xử lý', hint: 'Một bước thao tác' },
  { shape: 'decision', label: 'Quyết định', hint: 'Rẽ nhánh theo điều kiện' },
  { shape: 'io', label: 'Nhập / Xuất', hint: 'Dữ liệu vào/ra' },
  { shape: 'database', label: 'Dữ liệu / Kho', hint: 'Lưu trữ dữ liệu' },
  { shape: 'subroutine', label: 'Chương trình con', hint: 'Quy trình con' },
]

export const DIR_OPTIONS: { dir: FlowDir; label: string }[] = [
  { dir: 'TD', label: 'Trên → Dưới' },
  { dir: 'LR', label: 'Trái → Phải' },
  { dir: 'BT', label: 'Dưới → Trên' },
  { dir: 'RL', label: 'Phải → Trái' },
]

const DELIM: Record<FlowShape, [string, string]> = {
  terminal: ['([', '])'],
  process: ['[', ']'],
  decision: ['{', '}'],
  io: ['[/', '/]'],
  database: ['[(', ')]'],
  subroutine: ['[[', ']]'],
}

const ARROW: Record<EdgeStyle, string> = {
  solid: '-->',
  dashed: '-.->',
  thick: '==>',
}

// ----- sinh Mermaid -----
function fmtText(t: string): string {
  const s = (t ?? '').trim() || ' '
  // Ký tự đặc biệt của mermaid → bọc trong ngoặc kép.
  if (/["[\]{}()|<>#&;]/.test(s)) return `"${s.replace(/"/g, '#quot;')}"`
  return s
}

/** Sinh mã Mermaid flowchart sạch từ model (dùng cho preview + panel read-only). */
export function toMermaid(map: FlowMap): string {
  const lines: string[] = [`flowchart ${map.dir}`]
  for (const n of map.nodes) {
    const [o, c] = DELIM[n.shape]
    lines.push(`  ${n.id}${o}${fmtText(n.text)}${c}`)
  }
  for (const e of map.edges) {
    const arrow = ARROW[e.style ?? 'solid']
    const lbl = e.label && e.label.trim() ? `|${fmtText(e.label)}|` : ''
    lines.push(`  ${e.from} ${arrow}${lbl} ${e.to}`)
  }
  return lines.join('\n')
}

/** Chuỗi lưu trữ: mermaid + comment chứa model JSON để khôi phục nguyên trạng. */
export function serialize(map: FlowMap): string {
  const model = {
    v: 1,
    dir: map.dir,
    nodes: map.nodes.map((n) => ({
      id: n.id,
      text: n.text,
      shape: n.shape,
      x: Math.round(n.x),
      y: Math.round(n.y),
    })),
    edges: map.edges.map((e) => ({
      id: e.id,
      from: e.from,
      to: e.to,
      ...(e.label ? { label: e.label } : {}),
      ...(e.style && e.style !== 'solid' ? { style: e.style } : {}),
    })),
  }
  return `${toMermaid(map)}\n%% ${MARKER}:${JSON.stringify(model)}`
}

/** Lấy phần mermaid thuần (bỏ dòng marker) để render preview/embed. */
export function toMermaidContent(content: string): string {
  const body = content
    .split('\n')
    .filter((l) => !l.trimStart().startsWith(`%% ${MARKER}`))
    .join('\n')
    .trim()
  return body || toMermaid(defaultFlowMap())
}

// ----- parse -----
export function parseFlowMap(content: string): FlowMap {
  if (!content.trim()) return defaultFlowMap()

  const mi = content.indexOf(`${MARKER}:`)
  if (mi >= 0) {
    const after = content.slice(mi + MARKER.length + 1)
    const nl = after.indexOf('\n')
    const jsonStr = (nl >= 0 ? after.slice(0, nl) : after).trim()
    const restored = restoreModel(jsonStr)
    if (restored) return restored
  }

  const parsed = parseMermaid(content)
  return parsed.nodes.length ? autoLayout(parsed) : defaultFlowMap()
}

function restoreModel(jsonStr: string): FlowMap | null {
  try {
    const data = JSON.parse(jsonStr)
    if (!Array.isArray(data?.nodes) || data.nodes.length === 0) return null
    const dir: FlowDir = (['TD', 'LR', 'BT', 'RL'] as const).includes(data.dir) ? data.dir : 'TD'
    const nodes: FlowNode[] = data.nodes.map((n: FlowNode) => ({
      id: String(n.id),
      text: typeof n.text === 'string' ? n.text : '',
      shape: (SHAPES.some((s) => s.shape === n.shape) ? n.shape : 'process') as FlowShape,
      x: typeof n.x === 'number' ? n.x : 0,
      y: typeof n.y === 'number' ? n.y : 0,
    }))
    const ids = new Set(nodes.map((n) => n.id))
    const edges: FlowEdge[] = Array.isArray(data.edges)
      ? data.edges
          .filter((e: FlowEdge) => ids.has(String(e.from)) && ids.has(String(e.to)))
          .map((e: FlowEdge) => ({
            id: String(e.id ?? uid()),
            from: String(e.from),
            to: String(e.to),
            ...(e.label ? { label: String(e.label) } : {}),
            ...(e.style === 'dashed' || e.style === 'thick' ? { style: e.style } : {}),
          }))
      : []
    return { dir, nodes, edges }
  } catch {
    return null
  }
}

// Bảng cú pháp hình khối → shape (kiểm tra loại đặc thù trước loại tổng quát).
const SHAPE_TOKENS: { shape: FlowShape; re: RegExp }[] = [
  { shape: 'terminal', re: /^\(\[([\s\S]*)\]\)$/ },
  { shape: 'subroutine', re: /^\[\[([\s\S]*)\]\]$/ },
  { shape: 'database', re: /^\[\(([\s\S]*)\)\]$/ },
  { shape: 'io', re: /^\[[/\\]([\s\S]*)[/\\]\]$/ },
  { shape: 'decision', re: /^\{\{?([\s\S]*?)\}?\}$/ },
  { shape: 'process', re: /^\[([\s\S]*)\]$/ },
  { shape: 'process', re: /^\(\(([\s\S]*)\)\)$/ },
  { shape: 'process', re: /^\(([\s\S]*)\)$/ },
]

function unquote(s: string): string {
  let t = s.trim()
  if (t.length >= 2 && t.startsWith('"') && t.endsWith('"')) t = t.slice(1, -1)
  return t.replace(/#quot;/g, '"').trim()
}

function parseShapeToken(raw: string): { shape: FlowShape; text: string } {
  for (const { shape, re } of SHAPE_TOKENS) {
    const m = re.exec(raw)
    if (m) return { shape, text: unquote(m[1]) }
  }
  return { shape: 'process', text: unquote(raw) }
}

// Cú pháp node: id + (tuỳ chọn) khối hình. Thứ tự nhánh: loại đặc thù trước.
const NODE_RE =
  /^([A-Za-z0-9_]+)\s*((?:\(\[[^\]]*\]\))|(?:\[\[[^\]]*\]\])|(?:\[\([^)]*\)\])|(?:\[[/\\][^\]]*[/\\]\])|(?:\{\{[^}]*\}\})|(?:\{[^}]*\})|(?:\[[^\]]*\])|(?:\(\([^)]*\)\))|(?:\([^)]*\)))?/
// Liên kết dạng `-->`, `-.->`, `==>`… kèm nhãn `|...|` tuỳ chọn.
const LINK_RE = /^\s*(-\.->|-\.-|==>|===|-->|---|~~~)\s*(?:\|([^|]*)\|\s*)?/
// Liên kết có nhãn giữa: `-- text -->`, `== text ==>`.
const MIDLABEL_RE = /^\s*(?:--\s*([^|]*?)\s*-->|==\s*([^|]*?)\s*==>)\s*/

function styleOf(op: string): EdgeStyle {
  if (op.startsWith('-.')) return 'dashed'
  if (op.startsWith('=')) return 'thick'
  return 'solid'
}

function parseMermaid(content: string): FlowMap {
  let dir: FlowDir = 'TD'
  const nodeMap = new Map<string, FlowNode>()
  const edges: FlowEdge[] = []

  const ensure = (id: string): FlowNode => {
    let n = nodeMap.get(id)
    if (!n) {
      n = { id, text: id, shape: 'process', x: 0, y: 0 }
      nodeMap.set(id, n)
    }
    return n
  }

  for (const raw of content.split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('%%')) continue
    const head = /^(?:flowchart|graph)\s+(TD|TB|BT|LR|RL)\b/i.exec(line)
    if (head) {
      const d = head[1].toUpperCase()
      dir = (d === 'TB' ? 'TD' : d) as FlowDir
      continue
    }
    if (/^(subgraph|end|classDef|class|style|linkStyle|click|direction)\b/i.test(line)) continue

    // Tách câu lệnh thành chuỗi node nối bởi các liên kết.
    let s = line
    let prevId: string | null = null
    let pending: { label?: string; style: EdgeStyle } | null = null
    let guard = 0
    while (s.length && guard++ < 200) {
      const nm = NODE_RE.exec(s)
      if (!nm) break
      const id = nm[1]
      const node = ensure(id)
      if (nm[2]) {
        const parsed = parseShapeToken(nm[2])
        node.shape = parsed.shape
        node.text = parsed.text
      }
      s = s.slice(nm[0].length)
      if (prevId && pending) {
        edges.push({
          id: uid(),
          from: prevId,
          to: id,
          ...(pending.label ? { label: pending.label } : {}),
          ...(pending.style !== 'solid' ? { style: pending.style } : {}),
        })
      }
      prevId = id
      pending = null

      const mid = MIDLABEL_RE.exec(s)
      if (mid) {
        pending = { label: (mid[1] ?? mid[2] ?? '').trim() || undefined, style: mid[2] ? 'thick' : 'solid' }
        s = s.slice(mid[0].length)
        continue
      }
      const lk = LINK_RE.exec(s)
      if (lk) {
        pending = { label: lk[2]?.trim() || undefined, style: styleOf(lk[1]) }
        s = s.slice(lk[0].length)
        continue
      }
      break // hết liên kết trong câu này
    }
  }

  return { dir, nodes: [...nodeMap.values()], edges }
}

// ----- tự động sắp xếp (layered layout) -----
export function autoLayout(map: FlowMap): FlowMap {
  const next: FlowMap = {
    dir: map.dir,
    nodes: map.nodes.map((n) => ({ ...n })),
    edges: map.edges.map((e) => ({ ...e })),
  }
  const ids = next.nodes.map((n) => n.id)
  if (!ids.length) return next
  const idSet = new Set(ids)
  const validEdges = next.edges.filter((e) => idSet.has(e.from) && idSet.has(e.to) && e.from !== e.to)

  // Phân lớp bằng đường-dài-nhất (nới lỏng có chặn số vòng).
  const layer = new Map<string, number>(ids.map((id) => [id, 0]))
  for (let iter = 0; iter < ids.length; iter++) {
    let changed = false
    for (const e of validEdges) {
      const nl = layer.get(e.from)! + 1
      if (nl > layer.get(e.to)!) {
        layer.set(e.to, nl)
        changed = true
      }
    }
    if (!changed) break
  }

  const byLayer = new Map<number, string[]>()
  for (const id of ids) {
    const L = layer.get(id)!
    if (!byLayer.has(L)) byLayer.set(L, [])
    byLayer.get(L)!.push(id)
  }
  const layers = [...byLayer.keys()].sort((a, b) => a - b)

  // Sắp thứ tự trong mỗi lớp theo trọng tâm của các đỉnh cha (giảm cắt nhau).
  const idx = new Map<string, number>()
  layers.forEach((L, li) => {
    const arr = byLayer.get(L)!
    if (li === 0) {
      arr.forEach((id, i) => idx.set(id, i))
    } else {
      const bary = (id: string) => {
        const ps = validEdges.filter((e) => e.to === id && idx.has(e.from)).map((e) => idx.get(e.from)!)
        return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : Number.MAX_SAFE_INTEGER
      }
      arr.sort((a, b) => bary(a) - bary(b))
      arr.forEach((id, i) => idx.set(id, i))
    }
  })

  const vertical = map.dir === 'TD' || map.dir === 'BT'
  const MAIN = vertical ? 130 : 230
  const CROSS = vertical ? 200 : 104
  const signMain = map.dir === 'BT' || map.dir === 'RL' ? -1 : 1

  for (const L of layers) {
    const arr = byLayer.get(L)!
    const n = arr.length
    arr.forEach((id, i) => {
      const cross = (i - (n - 1) / 2) * CROSS
      const main = signMain * L * MAIN
      const node = next.nodes.find((x) => x.id === id)!
      if (vertical) {
        node.x = cross
        node.y = main
      } else {
        node.x = main
        node.y = cross
      }
    })
  }
  return next
}

export function defaultFlowMap(): FlowMap {
  const a = uid()
  const b = uid()
  const c = uid()
  const d = uid()
  const map: FlowMap = {
    dir: 'TD',
    nodes: [
      { id: a, text: 'Bắt đầu', shape: 'terminal', x: 0, y: 0 },
      { id: b, text: 'Quyết định?', shape: 'decision', x: 0, y: 0 },
      { id: c, text: 'Làm', shape: 'process', x: 0, y: 0 },
      { id: d, text: 'Kết thúc', shape: 'terminal', x: 0, y: 0 },
    ],
    edges: [
      { id: uid(), from: a, to: b },
      { id: uid(), from: b, to: c, label: 'Có' },
      { id: uid(), from: b, to: d, label: 'Không' },
      { id: uid(), from: c, to: d },
    ],
  }
  return autoLayout(map)
}
