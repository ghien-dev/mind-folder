import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronIcon, CheckIcon } from './icons'

/**
 * Bộ mảnh ghép dùng chung cho thanh công cụ của MỌI loại note.
 *
 * Trước đây mỗi plugin tự dựng thanh công cụ riêng (segmented ở markdown, mm-tools
 * ở sơ đồ, tab ở kanban) nên cùng một hành động lại nằm ở chỗ khác nhau, trông
 * khác nhau, giữa các loại note. Ở đây chỉ có một ngữ pháp: nút icon vuông gom
 * thành nhóm, các nhóm ngăn nhau bằng vạch dọc, nhóm nào cũng có thể tràn xuống
 * dòng khi màn hình hẹp.
 */

export function EdBar({ children }: { children: ReactNode }) {
  return (
    <div className="ed-bar" role="toolbar">
      {children}
    </div>
  )
}

export function EdGroup({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <div className="ed-group" role="group" aria-label={label}>
      {children}
    </div>
  )
}

/** Vạch ngăn giữa hai nhóm nút */
export function EdSep() {
  return <span className="ed-sep" aria-hidden="true" />
}

/** Khoảng đẩy phần còn lại sang mép phải */
export function EdSpacer() {
  return <span className="ed-spacer" />
}

interface EdBtnProps {
  /** Vừa là tooltip vừa là nhãn cho trình đọc màn hình — nút icon không có chữ */
  title: string
  onClick: () => void
  children: ReactNode
  active?: boolean
  disabled?: boolean
  /** Chữ hiện cạnh icon, chỉ dùng cho vài nút quan trọng cần đọc được ngay */
  label?: string
  danger?: boolean
}

export function EdBtn({ title, onClick, children, active, disabled, label, danger }: EdBtnProps) {
  return (
    <button
      type="button"
      className={`ed-btn${active ? ' active' : ''}${danger ? ' danger' : ''}${label ? ' has-label' : ''}`}
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      // Giữ vùng chọn trong ô soạn thảo: mousedown mặc định sẽ kéo focus khỏi
      // ProseMirror, và lệnh định dạng sẽ chạy trên một vùng chọn vừa biến mất.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
      {label && <span className="ed-btn-label">{label}</span>}
    </button>
  )
}

interface EdMenuProps {
  /** Nội dung nút bấm mở menu */
  trigger: ReactNode
  title: string
  children: (close: () => void) => ReactNode
  /** Menu bám mép phải của nút — dùng cho nút nằm sát cạnh phải thanh công cụ */
  alignRight?: boolean
  active?: boolean
  wide?: boolean
}

/**
 * Menu thả xuống. Đóng bằng lớp phủ trong suốt (giống mm-menu sẵn có) và bằng
 * phím Esc — bấm ra ngoài để thoát là phản xạ, nhưng bàn phím cũng phải ra được.
 */
export function EdMenu({ trigger, title, children, alignRight, active, wide }: EdMenuProps) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open])

  return (
    <div className="ed-menu-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`ed-btn ed-btn-menu${open || active ? ' active' : ''}`}
        title={title}
        aria-label={title}
        aria-haspopup="menu"
        aria-expanded={open}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((v) => !v)}
      >
        {trigger}
        <ChevronIcon />
      </button>
      {open && (
        <>
          <div className="ed-menu-overlay" onClick={() => setOpen(false)} />
          <div
            className={`ed-menu${alignRight ? ' align-right' : ''}${wide ? ' wide' : ''}`}
            role="menu"
          >
            {children(() => setOpen(false))}
          </div>
        </>
      )}
    </div>
  )
}

interface EdMenuItemProps {
  onClick: () => void
  children: ReactNode
  /** Dòng mô tả nhỏ bên dưới, cho những lệnh có hệ quả cần nói rõ */
  hint?: string
  icon?: ReactNode
  checked?: boolean
  danger?: boolean
}

export function EdMenuItem({ onClick, children, hint, icon, checked, danger }: EdMenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      className={`ed-menu-item${danger ? ' danger' : ''}`}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {icon && <span className="ed-menu-icon">{icon}</span>}
      <span className="ed-menu-text">
        <span className="ed-menu-label">{children}</span>
        {hint && <span className="ed-menu-hint">{hint}</span>}
      </span>
      {checked && (
        <span className="ed-menu-check">
          <CheckIcon />
        </span>
      )}
    </button>
  )
}

export function EdMenuSep() {
  return <span className="ed-menu-sep" aria-hidden="true" />
}
