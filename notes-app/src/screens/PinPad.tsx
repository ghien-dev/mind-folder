import { useRef } from 'react'

/**
 * Bàn phím số kiểu máy tính cầm tay.
 *
 * Điểm quan trọng về hành vi: nút dùng `onPointerDown` + `preventDefault` thay vì
 * `onClick`. Mặc định trình duyệt sẽ chuyển focus sang nút khi bấm, làm ô nhập
 * PIN mất con trỏ và người dùng không gõ tiếp bằng bàn phím thật được. Chặn hành
 * vi mặc định giữ focus nguyên chỗ cũ.
 */
export function PinPad({
  onDigit,
  onBackspace,
  onClear,
  disabled,
}: {
  onDigit: (d: string) => void
  onBackspace: () => void
  onClear: () => void
  disabled?: boolean
}) {
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const press = (e: React.PointerEvent, fn: () => void) => {
    e.preventDefault() // giữ focus ở ô input
    if (disabled) return
    fn()
  }

  // Giữ nút xoá một lúc thì xoá sạch — nhanh hơn bấm lùi từng ký tự
  const startHold = () => {
    holdTimer.current = setTimeout(() => onClear(), 550)
  }
  const endHold = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current)
    holdTimer.current = null
  }

  return (
    <div className="pinpad" role="group" aria-label="Bàn phím số">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
        <button
          key={d}
          type="button"
          className="pinpad-key"
          disabled={disabled}
          onPointerDown={(e) => press(e, () => onDigit(d))}
        >
          {d}
        </button>
      ))}
      <button
        type="button"
        className="pinpad-key pinpad-key-fn"
        disabled={disabled}
        onPointerDown={(e) => press(e, onClear)}
        title="Xoá hết"
      >
        C
      </button>
      <button
        type="button"
        className="pinpad-key"
        disabled={disabled}
        onPointerDown={(e) => press(e, () => onDigit('0'))}
      >
        0
      </button>
      <button
        type="button"
        className="pinpad-key pinpad-key-fn"
        disabled={disabled}
        onPointerDown={(e) => {
          press(e, onBackspace)
          startHold()
        }}
        onPointerUp={endHold}
        onPointerLeave={endHold}
        title="Xoá lùi (giữ để xoá hết)"
      >
        ⌫
      </button>
    </div>
  )
}

/** Ô nhập PIN có nút con mắt để xem lại */
export function PinField({
  value,
  onChange,
  placeholder,
  visible,
  onToggleVisible,
  inputRef,
  autoFocus,
  onFocus,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  visible: boolean
  onToggleVisible: () => void
  inputRef?: React.RefObject<HTMLInputElement>
  autoFocus?: boolean
  onFocus?: () => void
}) {
  // readOnly chặn bàn phím ảo trên điện thoại hiện lên (đã có PinPad rồi),
  // nhưng vẫn tự xử lý phím vật lý để gõ trên desktop bình thường được
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key >= '0' && e.key <= '9') {
      e.preventDefault()
      onChange(value + e.key)
    } else if (e.key === 'Backspace') {
      e.preventDefault()
      onChange(value.slice(0, -1))
    } else if (e.key === 'Delete') {
      e.preventDefault()
      onChange('')
    }
  }

  return (
    <div className="pin-field">
      <input
        ref={inputRef}
        className="modal-input pin-input"
        type={visible ? 'text' : 'password'}
        inputMode="numeric"
        autoComplete="off"
        autoFocus={autoFocus}
        readOnly
        placeholder={placeholder}
        value={value}
        onFocus={onFocus}
        onKeyDown={handleKeyDown}
      />
      <button
        type="button"
        className="pin-eye"
        title={visible ? 'Ẩn mã PIN' : 'Xem mã PIN'}
        onPointerDown={(e) => {
          e.preventDefault() // đừng cướp focus khỏi ô đang nhập
          onToggleVisible()
        }}
      >
        {visible ? '🙈' : '👁'}
      </button>
    </div>
  )
}
