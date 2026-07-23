import { useMemo } from 'react'
import { KanbanBoard } from '../../components/KanbanBoard'
import { EditorShell } from '../../components/editor/EditorShell'
import { EdBtn, EdGroup, EdSep } from '../../components/editor/Toolbar'
import { parseKanban, serializeKanban, type KanbanColumn } from './parse'
import type { NotePlugin, EditorProps, EmbedProps } from '../types'

function KanbanEditor({ noteId, content, onChange }: EditorProps) {
  const columns = useMemo(() => parseKanban(content), [content])
  const doneCount = columns.reduce((n, c) => n + c.cards.filter((k) => k.done).length, 0)

  const update = (next: KanbanColumn[]) => onChange(serializeKanban(next))

  return (
    <EditorShell
      noteId={noteId}
      markdown={content}
      bodyClassName="kanban-scroll"
      tools={
        <>
          <EdGroup label="Bảng">
            <EdBtn
              title="Thêm một cột mới vào cuối bảng"
              label="Thêm cột"
              onClick={() => update([...columns, { title: 'Cột mới', cards: [] }])}
            >
              <span className="ed-glyph">＋</span>
            </EdBtn>
          </EdGroup>
          <EdSep />
          <EdGroup label="Dọn dẹp">
            <EdBtn
              title={
                doneCount > 0
                  ? `Bỏ ${doneCount} thẻ đã đánh dấu xong khỏi bảng`
                  : 'Chưa có thẻ nào được đánh dấu xong'
              }
              label={doneCount > 0 ? `Dọn ${doneCount} thẻ xong` : 'Dọn thẻ xong'}
              disabled={doneCount === 0}
              onClick={() =>
                update(columns.map((c) => ({ ...c, cards: c.cards.filter((k) => !k.done) })))
              }
            >
              <span className="ed-glyph">✓</span>
            </EdBtn>
          </EdGroup>
        </>
      }
    >
      <KanbanBoard columns={columns} onChange={update} />
    </EditorShell>
  )
}

function KanbanEmbed({ content }: EmbedProps) {
  const columns = parseKanban(content)
  return (
    <div className="kanban-scroll">
      <KanbanBoard columns={columns} readOnly />
    </div>
  )
}

export const kanbanPlugin: NotePlugin = {
  id: 'kanban',
  name: 'Kanban',
  icon: '✅',
  description: 'Bảng to-do kéo thả, lưu ra markdown tương thích Obsidian Kanban',
  defaultTitle: 'Bảng mới',
  defaultContent: '## Cần làm\n\n- [ ] Việc đầu tiên\n\n## Đang làm\n\n\n## Xong\n',
  Editor: KanbanEditor,
  Embed: KanbanEmbed,
  fences: ['kanban'],
}
