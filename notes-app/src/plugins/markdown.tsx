import { SplitEditor } from '../components/SplitEditor'
import { MarkdownView } from '../components/MarkdownView'
import type { NotePlugin, EditorProps, EmbedProps } from './types'

function MarkdownEditor({ content, onChange }: EditorProps) {
  return (
    <SplitEditor
      value={content}
      onChange={onChange}
      placeholder="# Viết markdown ở đây…"
      preview={<MarkdownView markdown={content} />}
    />
  )
}

function MarkdownEmbed({ content }: EmbedProps) {
  return <MarkdownView markdown={content} />
}

export const markdownPlugin: NotePlugin = {
  id: 'markdown',
  name: 'Markdown',
  icon: '📝',
  description: 'Ghi chú văn bản GitHub-Flavored Markdown',
  defaultTitle: 'Note mới',
  defaultContent: '# Tiêu đề\n\nNội dung…\n',
  Editor: MarkdownEditor,
  Embed: MarkdownEmbed,
}
