import { useState } from 'react'
import { MindmapBlock } from '../../components/MindmapBlock'
import { ExportMenu } from '../../components/editor/ExportMenu'
import type { NotePlugin, EditorProps, EmbedProps } from '../types'
import { MindmapCanvas } from './MindmapCanvas'
import { parseMindMap, serializeMindMap, type MindMap } from './model'

function MindmapEditor({ noteId, content, onChange }: EditorProps) {
  // Model là nguồn sự thật khi soạn; content chỉ được parse 1 lần lúc mở note
  // (NoteEditor gắn key theo note.id nên component remount khi đổi note).
  const [map, setMap] = useState<MindMap>(() => parseMindMap(content))
  const [markdown, setMarkdown] = useState(content)

  const update = (next: MindMap) => {
    setMap(next)
    const md = serializeMindMap(next)
    setMarkdown(md)
    onChange(md)
  }

  // Không bọc EditorShell: canvas đã có sẵn thanh công cụ của nó, thêm một thanh
  // nữa ở trên chỉ để chứa mỗi nút Xuất là hai hàng nút cho một trình soạn thảo.
  // Nút Xuất đi thẳng vào mép phải thanh có sẵn, đúng vị trí nó đứng ở các loại
  // note khác.
  return (
    <div className="mm-editor">
      <MindmapCanvas
        map={map}
        onChange={update}
        trailing={<ExportMenu noteId={noteId} markdown={markdown} />}
      />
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
