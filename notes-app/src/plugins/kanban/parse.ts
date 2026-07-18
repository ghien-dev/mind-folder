export interface KanbanCard {
  text: string
  done: boolean
}

export interface KanbanColumn {
  title: string
  cards: KanbanCard[]
}

/**
 * Định dạng markdown tương thích Obsidian Kanban:
 * mỗi `## Tiêu đề` là một cột, mỗi `- [ ] việc` / `- [x] việc` là một thẻ.
 */
export function parseKanban(md: string): KanbanColumn[] {
  const columns: KanbanColumn[] = []
  for (const line of md.split('\n')) {
    const heading = line.match(/^##\s+(.*)/)
    if (heading) {
      columns.push({ title: heading[1].trim(), cards: [] })
      continue
    }
    const card = line.match(/^[-*]\s+\[( |x|X)\]\s+(.*)/)
    if (card && columns.length > 0) {
      columns[columns.length - 1].cards.push({ done: card[1] !== ' ', text: card[2] })
    }
  }
  return columns
}

export function serializeKanban(columns: KanbanColumn[]): string {
  return columns
    .map(
      (col) =>
        `## ${col.title}\n\n` +
        col.cards.map((c) => `- [${c.done ? 'x' : ' '}] ${c.text}`).join('\n') +
        '\n',
    )
    .join('\n')
}
