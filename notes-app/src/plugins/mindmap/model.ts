// Mô hình dữ liệu cho Mind map tương tác.
//
// Một note mindmap được lưu dưới dạng JSON (cấu trúc cây + toạ độ tự do) bọc trong
// một comment đánh dấu, để phần "markdown view" vẫn có thể sinh ra outline read-only.
// Parser vẫn chấp nhận outline markdown thuần (fenced ```mindmap``` hoặc dữ liệu cũ).

export interface MindNode {
  id: string
  text: string
  /** null = node gốc (chủ đề trung tâm) */
  parentId: string | null
  /** toạ độ tâm node trong không gian world */
  x: number
  y: number
  /** đang thu gọn các node con (ẩn cây con) */
  collapsed?: boolean
}

export interface MindMap {
  nodes: MindNode[]
}

const MARKER = 'polynote-mindmap'
const H_GAP = 200 // khoảng cách ngang giữa các cấp
const V_GAP = 52 // khoảng cách dọc giữa các lá

const uid = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2)

/** Nội dung có phải định dạng model JSON của mindmap không */
export function isModelContent(content: string): boolean {
  return content.includes(MARKER)
}

export function rootNode(map: MindMap): MindNode | undefined {
  return map.nodes.find((n) => n.parentId === null) ?? map.nodes[0]
}

export function childrenOf(map: MindMap, id: string): MindNode[] {
  return map.nodes.filter((n) => n.parentId === id)
}

/** Tập id của node + toàn bộ con cháu (để chặn tạo vòng khi đổi nhánh) */
export function descendantIds(map: MindMap, id: string): Set<string> {
  const out = new Set<string>([id])
  let added = true
  while (added) {
    added = false
    for (const n of map.nodes) {
      if (n.parentId && out.has(n.parentId) && !out.has(n.id)) {
        out.add(n.id)
        added = true
      }
    }
  }
  return out
}

/** Gán toạ độ cho toàn cây theo layout dạng cây ngang (trái → phải) */
export function layout(map: MindMap): MindMap {
  const root = rootNode(map)
  if (!root) return map
  let cursor = 0
  const place = (node: MindNode, depth: number) => {
    node.x = depth * H_GAP
    const kids = childrenOf(map, node.id)
    if (kids.length === 0) {
      node.y = cursor * V_GAP
      cursor += 1
    } else {
      for (const k of kids) place(k, depth + 1)
      node.y = kids.reduce((s, k) => s + k.y, 0) / kids.length
    }
  }
  place(root, 0)
  return map
}

/** Parser tolerant: JSON model hoặc outline markdown */
export function parseMindMap(content: string): MindMap {
  const trimmed = content.trim()
  if (!trimmed) return layout(defaultMap())

  if (isModelContent(content)) {
    const start = content.indexOf('{', content.indexOf(MARKER))
    if (start >= 0) {
      try {
        const data = JSON.parse(content.slice(start))
        const nodes: MindNode[] = Array.isArray(data?.nodes) ? data.nodes : []
        if (nodes.length && nodes.some((n) => n.parentId === null)) {
          return normalize({ nodes })
        }
      } catch {
        // rơi xuống parse outline
      }
    }
  }
  return layout(parseOutline(content))
}

/** Sinh chuỗi lưu trữ: marker + JSON */
export function serializeMindMap(map: MindMap): string {
  const clean = map.nodes.map((n) => ({
    id: n.id,
    text: n.text,
    parentId: n.parentId,
    x: Math.round(n.x),
    y: Math.round(n.y),
    ...(n.collapsed ? { collapsed: true } : {}),
  }))
  return `<!-- ${MARKER}:v1 (chỉnh sửa bằng giao diện, không sửa tay) -->\n${JSON.stringify(
    { v: 1, nodes: clean },
  )}`
}

/** Sinh outline markdown read-only từ model (dùng cho markmap + panel Markdown) */
export function toOutline(map: MindMap): string {
  const root = rootNode(map)
  if (!root) return ''
  const lines: string[] = []
  const walk = (node: MindNode, depth: number) => {
    if (depth === 0) {
      lines.push(`# ${node.text}`)
    } else {
      lines.push(`${'  '.repeat(depth - 1)}- ${node.text}`)
    }
    for (const k of childrenOf(map, node.id)) walk(k, depth + 1)
  }
  walk(root, 0)
  return lines.join('\n')
}

/** Chuyển nội dung note bất kỳ thành outline markmap */
export function toMarkmapOutline(content: string): string {
  if (isModelContent(content)) return toOutline(parseMindMap(content))
  return content
}

export type LayoutMode = 'td' | 'bu' | 'lr' | 'rl' | 'balanced-h' | 'balanced-v'

export const LAYOUT_OPTIONS: { mode: LayoutMode; label: string }[] = [
  { mode: 'td', label: 'Cây từ trên xuống' },
  { mode: 'bu', label: 'Cây từ dưới lên' },
  { mode: 'lr', label: 'Cây từ trái qua' },
  { mode: 'rl', label: 'Cây từ phải qua' },
  { mode: 'balanced-h', label: 'Trung tâm · chia đều trái / phải' },
  { mode: 'balanced-v', label: 'Trung tâm · chia đều trên / dưới' },
]

const DEPTH_H = 210 // khoảng cách theo cấp (layout ngang)
const BREADTH_V = 62 // khoảng cách giữa các nhánh (layout ngang)
const DEPTH_V = 98 // khoảng cách theo cấp (layout dọc)
const BREADTH_H = 180 // khoảng cách giữa các nhánh (layout dọc)

/** Tính lại toạ độ toàn cây theo một kiểu trình bày. `compact` = sắp sát nhau (chế độ tối giản). Trả về map mới. */
export function computeLayout(map: MindMap, mode: LayoutMode, compact = false): MindMap {
  const root = rootNode(map)
  const next: MindMap = { nodes: map.nodes.map((n) => ({ ...n })) }
  if (!root) return next
  const pos = new Map<string, { x: number; y: number }>()

  const DH = compact ? 140 : DEPTH_H
  const BV = compact ? 30 : BREADTH_V
  const DV = compact ? 60 : DEPTH_V
  const BH = compact ? 116 : BREADTH_H

  // Gán depth (cấp) + breadth (thứ tự lá) cho một cây con
  const measure = (
    nodeId: string,
    depth: number,
    counter: { v: number },
    out: Map<string, { depth: number; breadth: number }>,
  ) => {
    const kids = childrenOf(map, nodeId)
    if (kids.length === 0) {
      out.set(nodeId, { depth, breadth: counter.v })
      counter.v += 1
    } else {
      for (const k of kids) measure(k.id, depth + 1, counter, out)
      const bs = kids.map((k) => out.get(k.id)!.breadth)
      out.set(nodeId, { depth, breadth: (Math.min(...bs) + Math.max(...bs)) / 2 })
    }
  }

  const center = (out: Map<string, { depth: number; breadth: number }>) => {
    const bs = [...out.values()].map((c) => c.breadth)
    return bs.length ? (Math.min(...bs) + Math.max(...bs)) / 2 : 0
  }

  if (mode === 'balanced-h' || mode === 'balanced-v') {
    const kids = childrenOf(map, root.id)
    const half = Math.ceil(kids.length / 2)
    pos.set(root.id, { x: 0, y: 0 })
    const placeGroup = (branches: MindNode[], sign: number) => {
      const out = new Map<string, { depth: number; breadth: number }>()
      const counter = { v: 0 }
      for (const b of branches) measure(b.id, 1, counter, out)
      const midB = center(out)
      for (const [id, c] of out) {
        const b = c.breadth - midB
        pos.set(
          id,
          mode === 'balanced-h'
            ? { x: sign * c.depth * DH, y: b * BV }
            : { x: b * BH, y: sign * c.depth * DV },
        )
      }
    }
    placeGroup(kids.slice(0, half), 1) // phải / dưới
    placeGroup(kids.slice(half), -1) // trái / trên
  } else {
    const out = new Map<string, { depth: number; breadth: number }>()
    measure(root.id, 0, { v: 0 }, out)
    const midB = center(out)
    for (const [id, c] of out) {
      const b = c.breadth - midB
      if (mode === 'lr') pos.set(id, { x: c.depth * DH, y: b * BV })
      else if (mode === 'rl') pos.set(id, { x: -c.depth * DH, y: b * BV })
      else if (mode === 'td') pos.set(id, { x: b * BH, y: c.depth * DV })
      else pos.set(id, { x: b * BH, y: -c.depth * DV }) // bu
    }
  }

  for (const n of next.nodes) {
    const p = pos.get(n.id)
    if (p) {
      n.x = p.x
      n.y = p.y
    }
  }
  return next
}

export function defaultMap(): MindMap {
  const root: MindNode = { id: uid(), text: 'Chủ đề trung tâm', parentId: null, x: 0, y: 0 }
  return { nodes: [root] }
}

// ----- helpers nội bộ -----

/** Bảo đảm đúng 1 gốc + có đủ x/y */
function normalize(map: MindMap): MindMap {
  const ids = new Set(map.nodes.map((n) => n.id))
  let rootId: string | null = null
  for (const n of map.nodes) {
    if (typeof n.x !== 'number') n.x = 0
    if (typeof n.y !== 'number') n.y = 0
    // parent trỏ tới node không tồn tại → coi như gốc
    if (n.parentId && !ids.has(n.parentId)) n.parentId = null
    if (n.parentId === null) {
      if (rootId === null) rootId = n.id
      else n.parentId = rootId // chỉ giữ 1 gốc
    }
  }
  return map
}

function parseOutline(content: string): MindMap {
  const nodes: MindNode[] = []
  const stack: { depth: number; id: string }[] = []
  let lastHeading = 0
  let rootId: string | null = null

  const add = (text: string, depth: number) => {
    while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop()
    let parentId = stack.length ? stack[stack.length - 1].id : null
    if (parentId === null && rootId !== null) parentId = rootId
    const node: MindNode = { id: uid(), text: text.trim() || '…', parentId, x: 0, y: 0 }
    if (parentId === null) rootId = node.id
    nodes.push(node)
    stack.push({ depth, id: node.id })
  }

  for (const raw of content.split('\n')) {
    const line = raw.replace(/\s+$/, '')
    if (!line.trim()) continue
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      const depth = heading[1].length
      lastHeading = depth
      add(heading[2], depth)
      continue
    }
    const bullet = /^(\s*)[-*+]\s+(.*)$/.exec(line)
    if (bullet) {
      const indent = Math.floor(bullet[1].replace(/\t/g, '  ').length / 2)
      add(bullet[2], lastHeading + 1 + indent)
      continue
    }
    // dòng văn bản thường → node cùng cấp với heading hiện tại + 1
    add(line.trim(), lastHeading + 1)
  }

  if (nodes.length === 0) return defaultMap()
  return { nodes }
}
