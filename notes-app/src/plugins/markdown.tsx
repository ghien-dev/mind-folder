import { RichTextEditor } from '../components/editor/RichTextEditor'
import { MarkdownView } from '../components/MarkdownView'
import type { NotePlugin, EditorProps, EmbedProps } from './types'

export function TextNoteEditor({ noteId, content, onChange }: EditorProps) {
  return (
    <RichTextEditor
      noteId={noteId}
      content={content}
      onChange={onChange}
      placeholder="Bắt đầu viết… dùng thanh công cụ phía trên để định dạng."
    />
  )
}

export function TextNoteEmbed({ content }: EmbedProps) {
  return <MarkdownView markdown={content} embeds />
}

export const markdownPlugin: NotePlugin = {
  id: 'markdown',
  name: 'Ghi chú',
  icon: '📝',
  description: 'Văn bản soạn bằng giao diện, nhúng được note khác — lưu ra Markdown',
  defaultTitle: 'Note mới',
  defaultContent: '# Tiêu đề\n\nNội dung…\n',
  Editor: TextNoteEditor,
  Embed: TextNoteEmbed,
}
