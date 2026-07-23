import { useState } from 'react'
import { TreeLogo } from './TreeLogo'

/**
 * Logo + ô tìm kiếm ở đầu sidebar — thay cho ba chấm đèn giao thông cũ.
 *
 * Icon bên phải ô nhập là kính lúp; sau khi tìm (Enter hoặc bấm kính lúp) nó đổi
 * thành dấu ✕ để xoá kết quả. Sửa lại nội dung khác với lần tìm gần nhất thì kính
 * lúp quay lại — dấu ✕ chỉ có nghĩa khi đang HIỂN THỊ kết quả của đúng chữ đó.
 */
export function SidebarSearch({ onSearch }: { onSearch: (query: string) => void }) {
  const [text, setText] = useState('')
  const [committed, setCommitted] = useState('')

  // Dấu ✕ chỉ hiện khi kết quả đang khớp đúng chữ trong ô — sửa chữ thì về kính lúp
  const showClear = committed !== '' && text === committed

  const submit = () => {
    const q = text.trim()
    setCommitted(q)
    onSearch(q)
  }

  const clear = () => {
    setText('')
    setCommitted('')
    onSearch('')
  }

  return (
    <div className="sidebar-brand">
      {/* Chỉ logo, không kèm chữ: tên "TreeNotes" đã nằm ngay dưới ở node gốc của
          cây, lặp lại lần nữa chỉ ăn mất chỗ của ô tìm kiếm */}
      <div className="brand-mark" title="TreeNotes">
        <TreeLogo />
      </div>

      <div className="brand-search">
        <input
          className="brand-search-input"
          type="text"
          placeholder="Tìm kiếm…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit()
            else if (e.key === 'Escape' && committed) clear()
          }}
        />
        <button
          type="button"
          className="brand-search-icon"
          title={showClear ? 'Xoá tìm kiếm' : 'Tìm kiếm'}
          onClick={showClear ? clear : submit}
        >
          {showClear ? <ClearIcon /> : <SearchIcon />}
        </button>
      </div>
    </div>
  )
}

function SearchIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="6.2" stroke="currentColor" strokeWidth="1.8" />
      <line
        x1="15.6"
        y1="15.6"
        x2="20"
        y2="20"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  )
}

function ClearIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <line x1="6" y1="6" x2="18" y2="18" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <line x1="18" y1="6" x2="6" y2="18" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  )
}
