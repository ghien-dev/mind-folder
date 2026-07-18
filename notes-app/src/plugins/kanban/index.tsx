import { useMemo, useState } from 'react'
import { KanbanBoard } from '../../components/KanbanBoard'
import { parseKanban, serializeKanban } from './parse'
import type { NotePlugin, EditorProps, EmbedProps } from '../types'

function KanbanEditor({ content, onChange }: EditorProps) {
  const [tab, setTab] = useState<'board' | 'source'>('board')
  const columns = useMemo(() => parseKanban(content), [content])

  return (
    <div className="split-editor">
      <div className="editor-toolbar">
        <div className="segmented">
          <button className={tab === 'board' ? 'active' : ''} onClick={() => setTab('board')}>
            Bảng
          </button>
          <button className={tab === 'source' ? 'active' : ''} onClick={() => setTab('source')}>
            Markdown
          </button>
        </div>
      </div>
      {tab === 'board' ? (
        <div className="kanban-scroll">
          <KanbanBoard columns={columns} onChange={(next) => onChange(serializeKanban(next))} />
        </div>
      ) : (
        <div className="split-panes mode-edit">
          <textarea
            className="editor-textarea"
            value={content}
            onChange={(e) => onChange(e.target.value)}
            spellCheck={false}
          />
        </div>
      )}
    </div>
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
  description: 'Bảng to-do kéo thả, lưu dạng markdown tương thích Obsidian Kanban',
  defaultTitle: 'Bảng mới',
  defaultContent: '## Cần làm\n\n- [ ] Việc đầu tiên\n\n## Đang làm\n\n\n## Xong\n',
  Editor: KanbanEditor,
  Embed: KanbanEmbed,
  fences: ['kanban'],
}
