import { useMemo, useState } from 'react'
import { MermaidBlock } from '../../components/MermaidBlock'
import type { NotePlugin, EditorProps, EmbedProps } from '../types'
import { FlowmapCanvas } from './FlowmapCanvas'
import { parseFlowMap, serialize, toMermaid, toMermaidContent, type FlowMap } from './model'

function FlowmapEditor({ content, onChange }: EditorProps) {
  // Model là nguồn sự thật khi soạn; content chỉ parse 1 lần lúc mở note
  // (NoteEditor gắn key theo note.id nên component remount khi đổi note).
  const [map, setMap] = useState<FlowMap>(() => parseFlowMap(content))
  const [view, setView] = useState<'canvas' | 'source'>('canvas')

  const update = (next: FlowMap) => {
    setMap(next)
    onChange(serialize(next))
  }

  const mermaidSrc = useMemo(() => toMermaid(map), [map])

  return (
    <div className="mm-editor">
      <div className="editor-toolbar">
        <div className="segmented">
          <button className={view === 'canvas' ? 'active' : ''} onClick={() => setView('canvas')}>
            Sơ đồ
          </button>
          <button className={view === 'source' ? 'active' : ''} onClick={() => setView('source')}>
            Mermaid
          </button>
        </div>
      </div>
      {/* Canvas luôn mounted (chỉ ẩn) để giữ nguyên khung nhìn khi đổi tab */}
      <FlowmapCanvas map={map} onChange={update} hidden={view !== 'canvas'} />
      {view === 'source' && (
        <div className="mm-source">
          <p className="mm-source-note">
            🔒 Mã Mermaid chỉ để xem — dùng tab «Sơ đồ» để chỉnh sửa bằng giao diện.
          </p>
          <pre className="mm-source-code">{mermaidSrc}</pre>
          <div className="fm-source-preview">
            <MermaidBlock content={mermaidSrc} />
          </div>
        </div>
      )}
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
