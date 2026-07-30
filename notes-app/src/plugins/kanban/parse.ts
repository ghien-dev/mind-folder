export interface KanbanCard {
  text: string
  done: boolean
  tag?: string
  color?: string
  /** Markdown mô tả thêm, nằm thụt lề dưới dòng checkbox khi lưu ra file */
  detail?: string
}

export interface KanbanColumn {
  title: string
  color?: string
  cards: KanbanCard[]
}

/** Metadata máy tự thêm, giấu trong comment HTML nên Obsidian vẫn hiện bình thường */
const COLOR_SUFFIX = /\s*<!--\s*color:\s*(#[0-9a-fA-F]{3,8})\s*-->\s*$/
/** Tag kiểu Obsidian: #tên đứng cuối dòng thẻ */
const TAG_SUFFIX = /\s+#(\S+)\s*$/

function stripColor(text: string): { text: string; color?: string } {
  const m = text.match(COLOR_SUFFIX)
  if (!m) return { text }
  return { text: text.slice(0, m.index), color: m[1] }
}

function stripTag(text: string): { text: string; tag?: string } {
  const m = text.match(TAG_SUFFIX)
  if (!m) return { text }
  return { text: text.slice(0, m.index), tag: m[1] }
}

/**
 * Định dạng markdown tương thích Obsidian Kanban:
 * mỗi `## Tiêu đề` là một cột, mỗi `- [ ] việc` / `- [x] việc` là một thẻ.
 * Tag (`#tên`) và màu (comment ẩn) nằm cuối dòng; mô tả chi tiết là các dòng
 * thụt lề 2 cách ngay dưới dòng thẻ.
 */
export function parseKanban(md: string): KanbanColumn[] {
  const columns: KanbanColumn[] = []
  const lines = md.split('\n').map((l) => l.replace(/\r$/, ''))

  let detailTarget: KanbanCard | null = null
  let detailLines: string[] | null = null

  const flushDetail = () => {
    if (detailTarget && detailLines) {
      while (detailLines.length && detailLines[detailLines.length - 1] === '') detailLines.pop()
      if (detailLines.length > 0) detailTarget.detail = detailLines.join('\n')
    }
    detailTarget = null
    detailLines = null
  }

  for (const line of lines) {
    const heading = line.match(/^##\s+(.*)/)
    if (heading) {
      flushDetail()
      const { text: title, color } = stripColor(heading[1])
      columns.push({ title, color, cards: [] })
      continue
    }
    const card = line.match(/^[-*]\s+\[( |x|X)\]\s+(.*)/)
    if (card && columns.length > 0) {
      flushDetail()
      const { text: withoutColor, color } = stripColor(card[2])
      const { text, tag } = stripTag(withoutColor)
      const newCard: KanbanCard = { done: card[1] !== ' ', text, tag, color }
      columns[columns.length - 1].cards.push(newCard)
      detailTarget = newCard
      detailLines = []
      continue
    }
    if (detailTarget && detailLines) {
      if (line.trim() === '') {
        detailLines.push('')
        continue
      }
      const indent = line.match(/^(?:  |\t)/)
      if (indent) {
        detailLines.push(line.slice(indent[0].length))
        continue
      }
    }
    flushDetail()
  }
  flushDetail()
  return columns
}

function serializeCard(c: KanbanCard): string {
  let body = c.tag ? `${c.text} #${c.tag}` : c.text
  let line = `- [${c.done ? 'x' : ' '}] ${body}`
  if (c.color) line += ` <!-- color:${c.color} -->`
  if (c.detail && c.detail.trim()) {
    const detailBlock = c.detail
      .split('\n')
      .map((d) => (d ? `  ${d}` : ''))
      .join('\n')
    line += `\n${detailBlock}`
  }
  return line
}

export function serializeKanban(columns: KanbanColumn[]): string {
  return columns
    .map((col) => {
      const heading = col.color ? `## ${col.title} <!-- color:${col.color} -->` : `## ${col.title}`
      return `${heading}\n\n` + col.cards.map(serializeCard).join('\n') + '\n'
    })
    .join('\n')
}
