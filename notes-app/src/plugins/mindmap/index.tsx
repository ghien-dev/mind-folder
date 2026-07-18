import { useMemo, useState } from 'react'
import { MindmapBlock } from '../../components/MindmapBlock'
import type { NotePlugin, EditorProps, EmbedProps } from '../types'
import { MindmapCanvas } from './MindmapCanvas'
import { parseMindMap, serializeMindMap, toOutline, type MindMap } from './model'

function MindmapEditor({ content, onChange }: EditorProps) {
  // Model là nguồn sự thật khi soạn; content chỉ được parse 1 lần lúc mở note
  // (NoteEditor gắn key theo note.id nên component remount khi đổi note).
  const [map, setMap] = useState<MindMap>(() => parseMindMap(content))
  const [view, setView] = useState<'canvas' | 'source'>('canvas')

  const update = (next: MindMap) => {
    setMap(next)
    onChange(serializeMindMap(next))
  }

  const outline = useMemo(() => toOutline(map), [map])

  return (
    <div className="mm-editor">
      <div className="editor-toolbar">
        <div className="segmented">
          <button className={view === 'canvas' ? 'active' : ''} onClick={() => setView('canvas')}>
            Sơ đồ
          </button>
          <button className={view === 'source' ? 'active' : ''} onClick={() => setView('source')}>
            Markdown
          </button>
        </div>
      </div>
      {/* Canvas luôn mounted (chỉ ẩn) để giữ nguyên khung nhìn khi đổi tab */}
      <MindmapCanvas map={map} onChange={update} hidden={view !== 'canvas'} />
      {view === 'source' && (
        <div className="mm-source">
          <p className="mm-source-note">
            🔒 Markdown chỉ để xem — dùng tab «Sơ đồ» để chỉnh sửa bằng giao diện.
          </p>
          <pre className="mm-source-code">{outline}</pre>
        </div>
      )}
    </div>
  )
}

function MindmapEmbed({ content }: EmbedProps) {
  return <MindmapBlock content={content} />
}

export const mindmapPlugin: NotePlugin = {
  id: 'mindmap',
  name: 'Mind map',
  icon: '🧠',
  description: 'Sơ đồ tư duy tương tác: kéo–thả, thêm/xoá/sửa node bằng giao diện',
  defaultTitle: 'Mind map mới',
  defaultContent: '# Chủ đề trung tâm\n\n## Nhánh 1\n\n- Ý tưởng\n\n## Nhánh 2\n\n- Ý tưởng\n',
  Editor: MindmapEditor,
  Embed: MindmapEmbed,
  fences: ['mindmap', 'markmap'],
}
