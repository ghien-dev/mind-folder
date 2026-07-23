import { useState } from 'react'
import { MermaidBlock } from '../../components/MermaidBlock'
import { ExportMenu } from '../../components/editor/ExportMenu'
import type { NotePlugin, EditorProps, EmbedProps } from '../types'
import { FlowmapCanvas } from './FlowmapCanvas'
import { parseFlowMap, serialize, toMermaidContent, type FlowMap } from './model'

function FlowmapEditor({ noteId, content, onChange }: EditorProps) {
  // Model là nguồn sự thật khi soạn; content chỉ parse 1 lần lúc mở note
  // (NoteEditor gắn key theo note.id nên component remount khi đổi note).
  const [map, setMap] = useState<FlowMap>(() => parseFlowMap(content))
  const [markdown, setMarkdown] = useState(content)

  const update = (next: FlowMap) => {
    setMap(next)
    const md = serialize(next)
    setMarkdown(md)
    onChange(md)
  }

  // Nút Xuất nối vào mép phải thanh công cụ sẵn có của canvas — xem ghi chú ở
  // mindmap/index.tsx về lý do không bọc thêm EditorShell.
  return (
    <div className="mm-editor">
      <FlowmapCanvas
        map={map}
        onChange={update}
        trailing={<ExportMenu noteId={noteId} markdown={markdown} />}
      />
    </div>
  )
}

function FlowmapEmbed({ content }: EmbedProps) {
  return <MermaidBlock content={toMermaidContent(content)} />
}

export const flowmapPlugin: NotePlugin = {
  id: 'flowmap',
  name: 'Flow map',
  icon: '🔀',
  description: 'Sơ đồ luồng tương tác: kéo–thả khối, nối mũi tên, tự sinh mã Mermaid',
  defaultTitle: 'Sơ đồ mới',
  defaultContent: 'flowchart TD\n  A([Bắt đầu]) --> B{Quyết định?}\n  B -->|Có| C[Làm]\n  B -->|Không| D([Kết thúc])\n  C --> D\n',
  Editor: FlowmapEditor,
  Embed: FlowmapEmbed,
  fences: ['mermaid'],
}
