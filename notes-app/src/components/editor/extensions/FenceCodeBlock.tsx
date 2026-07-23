import { useState } from 'react'
import CodeBlock from '@tiptap/extension-code-block'
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react'
import { allPlugins, fencePlugin } from '../../../plugins/registry'

/** Ngôn ngữ hay dùng, đứng sau nhóm sơ đồ do plugin cung cấp */
const PLAIN_LANGS = ['javascript', 'typescript', 'python', 'json', 'bash', 'sql', 'html', 'css']

/**
 * Khối mã có thanh riêng: chọn ngôn ngữ bằng dropdown, và nếu ngôn ngữ đó là một
 * loại sơ đồ mà app biết vẽ (mermaid, mindmap, kanban…) thì hiện luôn hình thay
 * vì mã.
 *
 * Đây là chỗ duy nhất còn gõ được chữ thô, và nó phải còn: mermaid không có cách
 * nhập nào khác ngoài viết mã. Nhưng mặc định vẫn là XEM HÌNH — người dùng chỉ
 * thấy mã khi tự bấm sang, nên khối mã không kéo cả tài liệu tụt về dạng nguồn.
 */
export const FenceCodeBlock = CodeBlock.extend({
  addNodeView() {
    return ReactNodeViewRenderer(FenceView)
  },
})

function FenceView({ node, updateAttributes, editor }: NodeViewProps) {
  const language = String(node.attrs.language ?? '')
  const plugin = language ? fencePlugin(language) : undefined
  const [showCode, setShowCode] = useState(false)

  // Ngôn ngữ không vẽ được thì chẳng có gì để xem ngoài chính đoạn mã
  const previewing = !!plugin && !showCode
  const source = node.textContent

  const fenceLangs = allPlugins().flatMap((p) => p.fences ?? [])

  return (
    <NodeViewWrapper className={`rt-fence${previewing ? ' is-previewing' : ''}`}>
      <div className="rt-fence-bar" contentEditable={false}>
        <select
          className="rt-fence-lang"
          value={language}
          disabled={!editor.isEditable}
          onChange={(e) => updateAttributes({ language: e.target.value })}
          title="Ngôn ngữ của khối mã"
        >
          <option value="">Mã thường</option>
          {fenceLangs.length > 0 && (
            <optgroup label="Vẽ được thành hình">
              {fenceLangs.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="Ngôn ngữ lập trình">
            {PLAIN_LANGS.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </optgroup>
        </select>

        {plugin && (
          <button
            type="button"
            className="rt-fence-toggle"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setShowCode((v) => !v)}
          >
            {previewing ? 'Sửa mã' : 'Xem hình'}
          </button>
        )}
      </div>

      {previewing && (
        <div className="rt-fence-preview" contentEditable={false}>
          {source.trim() ? (
            <plugin.Embed content={source} />
          ) : (
            <p className="rt-fence-empty">Khối {language} còn trống — bấm «Sửa mã» để viết.</p>
          )}
        </div>
      )}

      {/* Luôn nằm trong cây DOM kể cả khi đang xem hình: gỡ ra thì ProseMirror mất
          chỗ neo nội dung và khối mã sẽ không sửa được nữa. Ẩn bằng CSS. */}
      <pre className="rt-fence-code">
        <NodeViewContent as="code" />
      </pre>
    </NodeViewWrapper>
  )
}
