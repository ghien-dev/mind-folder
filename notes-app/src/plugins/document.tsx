import { useRef } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { SplitEditor } from '../components/SplitEditor'
import { MarkdownView } from '../components/MarkdownView'
import type { NotePlugin, EditorProps, EmbedProps } from './types'

function DocumentEditor({ noteId, content, onChange }: EditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const others = useLiveQuery(
    () => db.notes.where('id').notEqual(noteId).toArray(),
    [noteId],
  )

  const insertEmbed = (id: string) => {
    const ta = textareaRef.current
    const snippet = `\n![[${id}]]\n`
    if (ta) {
      const pos = ta.selectionStart
      onChange(content.slice(0, pos) + snippet + content.slice(pos))
    } else {
      onChange(content + snippet)
    }
  }

  return (
    <SplitEditor
      value={content}
      onChange={onChange}
      textareaRef={textareaRef}
      placeholder={'# Tài liệu\n\nNhúng note khác bằng ![[id-note]]…'}
      preview={<MarkdownView markdown={content} embeds />}
      toolbar={
        <select
          className="insert-select"
          value=""
          onChange={(e) => {
            if (e.target.value) insertEmbed(e.target.value)
          }}
        >
          <option value="">＋ Chèn note…</option>
          {(others ?? []).map((n) => (
            <option key={n.id} value={n.id}>
              {n.title}
            </option>
          ))}
        </select>
      }
    />
  )
}

function DocumentEmbed({ content }: EmbedProps) {
  return <MarkdownView markdown={content} embeds />
}

export const documentPlugin: NotePlugin = {
  id: 'document',
  name: 'Document',
  icon: '📚',
  description: 'Tài liệu markdown tổng hợp, nhúng được các note khác bằng ![[id]]',
  defaultTitle: 'Tài liệu mới',
  defaultContent: '# Tài liệu\n\nDùng nút «Chèn note» hoặc viết `![[id-note]]` để nhúng note khác.\n',
  Editor: DocumentEditor,
  Embed: DocumentEmbed,
}
