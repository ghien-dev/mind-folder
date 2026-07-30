/**
 * Phần hình học thuần của canvas mindmap — không dính React, không dính model.
 *
 * Tách ra vì có HAI nơi vẽ mindmap: trình soạn thảo note mindmap (MindmapCanvas)
 * và khung nhìn Mindmap của thư mục (explorer/FolderMindmap). Hai bên thao tác
 * lên hai thứ hoàn toàn khác nhau — một bên là JSON nằm trong note, một bên là
 * cây thư mục thật trên Drive — nhưng bề rộng node, đường cong nối và cách canh
 * khung phải giống nhau từng pixel. Để mỗi bên tự tính lấy thì cùng một bố cục
 * sẽ hiện ra hai kiểu tuỳ chỗ người dùng mở nó.
 */

export const NODE_H = 40
export const MIN_SCALE = 0.3
export const MAX_SCALE = 2.5

/** Chỗ đứng "đẹp" cho một nhánh mới: lệch phải cha một bậc, và cách anh em một dòng */
export const CHILD_DX = 200
export const SIB_DY = 58

const NODE_FONT = "600 14px -apple-system, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif"

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

export interface Viewport {
  tx: number
  ty: number
  scale: number
}

export interface Point {
  x: number
  y: number
}

// Đo bề rộng node theo nội dung (dùng chung 1 canvas 2d cho mọi lần đo)
let measureCtx: CanvasRenderingContext2D | null = null

/**
 * Bề rộng node vừa đủ ôm chữ.
 *
 * `extra` là chỗ chừa thêm cho thứ đứng cạnh chữ (icon của mục trong khung nhìn
 * thư mục). Cộng vào cả hai đầu chặn chứ không chỉ vào kết quả: node ngắn nhất
 * cũng phải rộng thêm đúng bằng phần icon chiếm chỗ, nếu không icon sẽ đè lên chữ.
 */
export function nodeWidth(text: string, extra = 0): number {
  if (!measureCtx) {
    measureCtx = document.createElement('canvas').getContext('2d')
    if (measureCtx) measureCtx.font = NODE_FONT
  }
  const w = measureCtx ? measureCtx.measureText(text || ' ').width : (text || ' ').length * 8
  return clamp(Math.round(w) + 44 + extra, 76 + extra, 300 + extra)
}

/** Toạ độ con trỏ → toạ độ trong không gian world */
export function toWorld(rect: DOMRect, vp: Viewport, clientX: number, clientY: number): Point {
  return {
    x: (clientX - rect.left - vp.tx) / vp.scale,
    y: (clientY - rect.top - vp.ty) / vp.scale,
  }
}

/** Khung nhìn ôm trọn các node và căn giữa. null = không có gì để ôm. */
export function fitViewport(
  boxes: { x: number; y: number; w: number }[],
  cw: number,
  ch: number,
): Viewport | null {
  if (boxes.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const b of boxes) {
    minX = Math.min(minX, b.x - b.w / 2)
    maxX = Math.max(maxX, b.x + b.w / 2)
    minY = Math.min(minY, b.y - NODE_H / 2)
    maxY = Math.max(maxY, b.y + NODE_H / 2)
  }
  const pad = 70
  const scale = clamp(
    Math.min(cw / (maxX - minX + pad * 2), ch / (maxY - minY + pad * 2)),
    MIN_SCALE,
    1.4,
  )
  return {
    scale,
    tx: cw / 2 - ((minX + maxX) / 2) * scale,
    ty: ch / 2 - ((minY + maxY) / 2) * scale,
  }
}

/** Đổi mức phóng nhưng giữ nguyên điểm (cx, cy) trên màn hình đứng yên tại chỗ */
export function zoomAt(vp: Viewport, cx: number, cy: number, scale: number): Viewport {
  const wx = (cx - vp.tx) / vp.scale
  const wy = (cy - vp.ty) / vp.scale
  return { scale, tx: cx - wx * scale, ty: cy - wy * scale }
}

/** Đường cong nối cha → con */
export function edgePath(p: Point, c: Point): string {
  const midX = (p.x + c.x) / 2
  return `M ${p.x} ${p.y} C ${midX} ${p.y}, ${midX} ${c.y}, ${c.x} ${c.y}`
}

/**
 * Điểm gom mọi dây nối tới các con: nằm sát mép node, lệch về phía trọng tâm của
 * đám con. Nối thẳng từ tâm node thì dây chui qua chính cái hộp của nó.
 */
export function junctionPoint(c: Point, kids: Point[], halfW: number, halfH: number): Point {
  if (kids.length === 0) return c
  let kx = 0
  let ky = 0
  for (const k of kids) {
    kx += k.x
    ky += k.y
  }
  let dx = kx / kids.length - c.x
  let dy = ky / kids.length - c.y
  const len = Math.hypot(dx, dy) || 1
  dx /= len
  dy /= len
  const t = Math.min(halfW / (Math.abs(dx) || 1e-6), halfH / (Math.abs(dy) || 1e-6))
  return { x: c.x + dx * (t + 6), y: c.y + dy * (t + 6) }
}
