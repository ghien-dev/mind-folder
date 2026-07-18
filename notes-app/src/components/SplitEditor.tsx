import { useState, type ReactNode, type Ref } from 'react'

type Mode = 'edit' | 'split' | 'preview'

interface SplitEditorProps {
  value: string
  onChange: (value: string) => void
  preview: ReactNode
  toolbar?: ReactNode
  placeholder?: string
  textareaRef?: Ref<HTMLTextAreaElement>
}

/**
 * Editor chia đôi dùng chung cho các plugin dạng text:
 * textarea bên trái, preview bên phải, có segmented control kiểu macOS.
 */
export function SplitEditor({ value, onChange, preview, toolbar, placeholder, textareaRef }: SplitEditorProps) {
  const [mode, setMode] = useState<Mode>(() => (window.innerWidth > 900 ? 'split' : 'edit'))

  return (
    <div className="split-editor">
      <div className="editor-toolbar">
        <div className="segmented">
          {(
            [
              ['edit', 'Soạn'],
              ['split', 'Chia đôi'],
              ['preview', 'Xem'],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              className={mode === m ? 'active' : ''}
              onClick={() => setMode(m)}
            >
              {label}
            </button>
          ))}
        </div>
        {toolbar}
      </div>
      <div className={`split-panes mode-${mode}`}>
        {mode !== 'preview' && (
          <textarea
            ref={textareaRef}
            className="editor-textarea"
            value={value}
            placeholder={placeholder}
            onChange={(e) => onChange(e.target.value)}
            spellCheck={false}
          />
        )}
        {mode !== 'edit' && <div className="editor-preview">{preview}</div>}
      </div>
    </div>
  )
}
