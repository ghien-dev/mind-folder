import { useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import Link from '@tiptap/extension-link'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Table from '@tiptap/extension-table'
import TableRow from '@tiptap/extension-table-row'
import TableCell from '@tiptap/extension-table-cell'
import TableHeader from '@tiptap/extension-table-header'
import Image from '@tiptap/extension-image'
import { Markdown } from 'tiptap-markdown'
import { EditorShell } from './EditorShell'
import { RichTextToolbar } from './RichTextToolbar'
import { InsertNoteMenu } from './InsertNoteMenu'
import { FenceCodeBlock } from './extensions/FenceCodeBlock'
import { NoteEmbedNode } from './extensions/NoteEmbedNode'
import { PlainText } from './extensions/PlainText'

/**
 * Chỉ cho phép những scheme thật sự là liên kết. Không có dòng này thì một note
 * chép từ nơi khác về có thể mang theo `javascript:` và biến thành nút chạy mã
 * ngay trong app đang giữ khoá két.
 */
const SAFE_LINK = /^(https?:|mailto:|tel:)/i

interface RichTextEditorProps {
  noteId: string
  /** Markdown lúc mở note. Sau đó model của editor là nguồn sự thật. */
  content: string
  onChange: (markdown: string) => void
  placeholder?: string
}

/**
 * Trình soạn thảo văn bản WYSIWYG cho note dạng chữ.
 *
 * Người dùng không nhìn thấy markdown ở đâu nữa: gõ chữ ra chữ, in đậm ra đậm.
 * Markdown vẫn là thứ được lưu lên Drive, nhưng chỉ như một ĐỊNH DẠNG TỆP —
 * đúng vai của nó — và chỉ lộ ra qua nút «Xuất markdown».
 */
export function RichTextEditor({ noteId, content, onChange, placeholder }: RichTextEditorProps) {
  /** Markdown mới nhất, để nút Xuất luôn lấy đúng thứ đang hiện trên màn hình */
  const [markdown, setMarkdown] = useState(content)

  // onChange được tạo mới mỗi lần cha render, mà editor thì chỉ dựng một lần —
  // giữ qua ref để callback trong editor không gọi vào bản cũ.
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        // Khối mã có node view riêng (chọn ngôn ngữ, vẽ mermaid/mindmap)
        codeBlock: false,
        // Node text thay bằng bản không escape dấu ngoặc vuông
        text: false,
        heading: { levels: [1, 2, 3, 4] },
      }),
      PlainText,
      FenceCodeBlock,
      Placeholder.configure({ placeholder: placeholder ?? 'Bắt đầu viết…' }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        validate: (href) => SAFE_LINK.test(href),
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      // Bắt buộc phải có, kể cả khi không ai chèn ảnh mới: thiếu nó thì mọi
      // ![alt](url) trong note cũ sẽ biến mất không dấu vết ngay lần lưu đầu.
      // allowBase64 để ảnh dán thẳng vào note vẫn nằm trong vùng được mã hoá,
      // thay vì thành một đường dẫn ra ngoài.
      Image.configure({ allowBase64: true }),
      NoteEmbedNode,
      Markdown.configure({
        // Không nhận HTML thô từ markdown: nội dung có thể đến từ máy khác qua
        // Drive, và app này đang giữ khoá két trong cùng một tab.
        html: false,
        tightLists: true,
        bulletListMarker: '-',
        linkify: false,
        breaks: false,
        transformPastedText: true,
        transformCopiedText: true,
      }),
    ],
    content,
    editorProps: {
      attributes: {
        class: 'rt-content markdown-body',
        spellcheck: 'false',
      },
    },
    onUpdate: ({ editor }) => {
      const next = editor.storage.markdown.getMarkdown()
      setMarkdown(next)
      onChangeRef.current(next)
    },
  })

  // Cố ý KHÔNG chốt lại markdown lúc unmount. onUpdate đã báo sau mỗi lần gõ nên
  // chẳng còn gì để chốt; mà ghi thêm một lần nữa thì CHỈ MỞ RỒI ĐÓNG một note
  // cũng đủ lưu bản chuẩn hoá của trình soạn thảo đè lên file — mỗi lần liếc qua
  // một note là một lần đồng bộ Drive vô cớ.
  return (
    <EditorShell
      noteId={noteId}
      markdown={markdown}
      tools={
        editor ? (
          <RichTextToolbar
            editor={editor}
            extra={<InsertNoteMenu editor={editor} noteId={noteId} />}
          />
        ) : null
      }
      bodyClassName="rt-body"
    >
      {/* Bấm vào khoảng trắng dưới đoạn cuối cũng đặt được con trỏ — không có nó
          thì phần trống dưới trang trông như vùng chết. */}
      <div className="rt-scroll" onMouseDown={() => editor?.chain().focus('end').run()}>
        <EditorContent editor={editor} onMouseDown={(e) => e.stopPropagation()} />
      </div>
    </EditorShell>
  )
}
