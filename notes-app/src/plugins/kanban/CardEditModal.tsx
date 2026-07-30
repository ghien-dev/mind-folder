import { useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import { Markdown } from 'tiptap-markdown'
import { PlainText } from '../../components/editor/extensions/PlainText'
import { EdBtn, EdGroup, EdSep } from '../../components/editor/Toolbar'
import { BulletListIcon, OrderedListIcon } from '../../components/editor/icons'
import { ColorSwatches } from './ColorSwatches'
import type { KanbanCard } from './parse'

interface CardEditModalProps {
  card: KanbanCard
  onSave: (card: KanbanCard) => void
  onClose: () => void
}

export function CardEditModal({ card, onSave, onClose }: CardEditModalProps) {
  const [title, setTitle] = useState(card.text)
  const [tag, setTag] = useState(card.tag ?? '')
  const [color, setColor] = useState<string | undefined>(card.color)
  const detailRef = useRef(card.detail ?? '')

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ codeBlock: false, text: false, heading: false }),
      PlainText,
      Placeholder.configure({ placeholder: 'Ghi chú thêm cho thẻ này…' }),
      Markdown.configure({
        html: false,
        tightLists: true,
        bulletListMarker: '-',
        linkify: false,
        breaks: false,
        transformPastedText: true,
        transformCopiedText: true,
      }),
    ],
    content: card.detail ?? '',
    editorProps: { attributes: { class: 'rt-content markdown-body kanban-detail-content' } },
    onUpdate: ({ editor }) => {
      detailRef.current = editor.storage.markdown.getMarkdown()
    },
  })

  const save = () => {
    const t = title.trim()
    if (!t) return
    onSave({
      ...card,
      text: t,
      tag: tag.trim() || undefined,
      color,
      detail: detailRef.current.trim() || undefined,
    })
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal kanban-edit-modal" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">Sửa thẻ</h2>

        <input
          className="modal-input"
          autoFocus
          value={title}
          placeholder="Tiêu đề thẻ"
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save()
            if (e.key === 'Escape') onClose()
          }}
        />

        <div className="kanban-edit-row">
          <input
            className="modal-input kanban-edit-tag"
            value={tag}
            placeholder="Tag"
            onChange={(e) => setTag(e.target.value.replace(/\s+/g, '-'))}
          />
          <ColorSwatches value={color} onChange={setColor} />
        </div>

        <div className="kanban-detail-box">
          {editor && (
            <div className="ed-bar kanban-detail-bar" role="toolbar">
              <EdGroup label="Định dạng chữ">
                <EdBtn
                  title="Đậm"
                  active={editor.isActive('bold')}
                  onClick={() => editor.chain().focus().toggleBold().run()}
                >
                  <span className="ed-glyph ed-glyph-bold">B</span>
                </EdBtn>
                <EdBtn
                  title="Nghiêng"
                  active={editor.isActive('italic')}
                  onClick={() => editor.chain().focus().toggleItalic().run()}
                >
                  <span className="ed-glyph ed-glyph-italic">I</span>
                </EdBtn>
                <EdBtn
                  title="Gạch ngang"
                  active={editor.isActive('strike')}
                  onClick={() => editor.chain().focus().toggleStrike().run()}
                >
                  <span className="ed-glyph ed-glyph-strike">S</span>
                </EdBtn>
              </EdGroup>
              <EdSep />
              <EdGroup label="Danh sách">
                <EdBtn
                  title="Danh sách gạch đầu dòng"
                  active={editor.isActive('bulletList')}
                  onClick={() => editor.chain().focus().toggleBulletList().run()}
                >
                  <BulletListIcon />
                </EdBtn>
                <EdBtn
                  title="Danh sách đánh số"
                  active={editor.isActive('orderedList')}
                  onClick={() => editor.chain().focus().toggleOrderedList().run()}
                >
                  <OrderedListIcon />
                </EdBtn>
              </EdGroup>
            </div>
          )}
          <div className="kanban-detail-scroll" onMouseDown={() => editor?.chain().focus('end').run()}>
            <EditorContent editor={editor} onMouseDown={(e) => e.stopPropagation()} />
          </div>
        </div>

        <div className="modal-actions">
          <button className="btn btn-primary" onClick={save}>
            Lưu
          </button>
          <button className="btn" onClick={onClose}>
            Hủy
          </button>
        </div>
      </div>
    </div>
  )
}
